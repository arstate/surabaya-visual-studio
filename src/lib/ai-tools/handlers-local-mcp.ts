import "server-only";
import {
  checkRateLimit as checkLocalMcpRateLimit,
  classifyLocalToolRisk,
  dispatchLocalMcpRpc,
  isAgentLiveConnected,
  LOCAL_MCP_APPROVAL_TIMEOUT_MS,
  pickOnlineAgentForProfile,
  requestUserApproval,
} from "@/lib/client-mcp";
import { sanitizeUntrustedText } from "@/lib/safe-fetch";
import type { AiContentPart } from "@/lib/ai";
import type { AiToolExecOptions, ToolExecResult } from "./types";

export async function executeLocalMcpTool(
  name: string,
  args: Record<string, unknown>,
  options: AiToolExecOptions,
  started: number,
): Promise<ToolExecResult | null> {
  switch (name) {
      case "local_mcp_search": {
        if (!options.profileId) {
          return {
            result: { ok: false, error: "Profil belum aktif." },
            traceNode: { id: `tool-lmcp-s-${Date.now()}`, type: "tool", label: "Cari Local MCP", status: "error", durationMs: Date.now() - started },
          };
        }
        const agent = pickOnlineAgentForProfile(
          options.profileId,
          typeof args.agentId === "string" ? args.agentId.trim() : undefined,
        );
        if (!agent) {
          return {
            result: { ok: false, error: "Belum ada Local MCP Hub yang terhubung. Buka tombol MCP di header Agent untuk pairing." },
            traceNode: { id: `tool-lmcp-s-${Date.now()}`, type: "tool", label: "Local MCP offline", status: "error", durationMs: Date.now() - started },
          };
        }
        const q = typeof args.query === "string" ? args.query.trim().toLowerCase() : "";
        const srvFilter = typeof args.server === "string" ? args.server.trim().toLowerCase() : "";
        const matches = agent.servers
          .filter((s) => s.enabled && (!srvFilter || s.name.toLowerCase() === srvFilter))
          .flatMap((s) => {
            const toolsFiltered = s.tools.filter(
              (t) =>
                !q ||
                s.name.toLowerCase().includes(q) ||
                t.name.toLowerCase().includes(q) ||
                t.description.toLowerCase().includes(q),
            );
            if (q && toolsFiltered.length === 0 && !s.name.toLowerCase().includes(q)) return [];
            return [{
              server: s.name,
              transport: s.transport,
              online: s.online,
              toolCount: s.toolCount,
              tools: toolsFiltered.slice(0, 30).map((t) => ({ name: t.name, description: t.description.slice(0, 160) })),
            }];
          });
        return {
          result: {
            ok: true,
            agentId: agent.id,
            agentLabel: agent.label,
            permissions: agent.permissions,
            matches,
          },
          traceNode: {
            id: `tool-lmcp-s-${Date.now()}`,
            type: "tool",
            label: `Cari Local MCP (${agent.label})`,
            detail: `${matches.length} server cocok`,
            status: "done",
            durationMs: Date.now() - started,
          },
        };
      }
      case "local_mcp_get_schema": {
        if (!options.profileId) throw new Error("Profil belum aktif.");
        const server = String(args.server || "").trim();
        const toolName = String(args.tool || "").trim();
        if (!server || !toolName) throw new Error("Parameter server dan tool wajib diisi.");
        const agent = pickOnlineAgentForProfile(
          options.profileId,
          typeof args.agentId === "string" ? args.agentId.trim() : undefined,
        );
        if (!agent) throw new Error("Local MCP Hub sedang offline.");
        const srv = agent.servers.find((s) => s.name === server);
        const cachedTool = srv?.tools.find((t) => t.name === toolName);
        if (cachedTool?.inputSchema) {
          return {
            result: { ok: true, server, tool: toolName, description: cachedTool.description, inputSchema: cachedTool.inputSchema },
            traceNode: {
              id: `tool-lmcp-sc-${Date.now()}`,
              type: "tool",
              label: `Skema ${server}.${toolName}`,
              status: "done",
              durationMs: Date.now() - started,
            },
          };
        }
        const rpc = await dispatchLocalMcpRpc({
          agentId: agent.id,
          profileId: options.profileId,
          method: "get_schema",
          server,
          tool: toolName,
          signal: options.signal,
        });
        return {
          result: rpc.ok ? { ok: true, server, tool: toolName, schema: rpc.result } : { ok: false, error: rpc.error },
          traceNode: {
            id: `tool-lmcp-sc-${Date.now()}`,
            type: "tool",
            label: `Skema ${server}.${toolName}`,
            status: rpc.ok ? "done" : "error",
            durationMs: Date.now() - started,
          },
        };
      }
      case "local_mcp_list_servers": {
        if (!options.profileId) throw new Error("Profil belum aktif.");
        const agent = pickOnlineAgentForProfile(
          options.profileId,
          typeof args.agentId === "string" ? args.agentId.trim() : undefined,
        );
        if (!agent) throw new Error("Local MCP Hub sedang offline.");
        let list = agent.servers;
        if (isAgentLiveConnected(agent.id)) {
          const rpc = await dispatchLocalMcpRpc({
            agentId: agent.id,
            profileId: options.profileId,
            method: "list_servers",
            server: "hub",
            tool: "list_servers",
            signal: options.signal,
          });
          if (rpc.ok && rpc.result && typeof rpc.result === "object" && Array.isArray((rpc.result as { servers?: unknown[] }).servers)) {
            list = (rpc.result as { servers: typeof agent.servers }).servers;
          }
        }
        return {
          result: {
            ok: true,
            agentId: agent.id,
            agentLabel: agent.label,
            permissions: agent.permissions,
            servers: list.map((s) => ({
              name: s.name,
              transport: s.transport,
              enabled: s.enabled,
              online: s.online,
              risky: Boolean(s.risky),
              toolCount: s.toolCount,
            })),
          },
          traceNode: {
            id: `tool-lmcp-ls-${Date.now()}`,
            type: "tool",
            label: `Daftar Server Local MCP`,
            detail: `${list.length} server`,
            status: "done",
            durationMs: Date.now() - started,
          },
        };
      }
      case "local_mcp_configure_server": {
        if (!options.profileId) throw new Error("Profil belum aktif.");
        const action = String(args.action || "").trim();
        const serverName = String(args.name || "").trim();
        if (!["add", "enable", "disable", "remove"].includes(action) || !/^[A-Za-z0-9._-]+$/.test(serverName)) {
          throw new Error("Parameter action/name tidak valid.");
        }
        const agent = pickOnlineAgentForProfile(
          options.profileId,
          typeof args.agentId === "string" ? args.agentId.trim() : undefined,
        );
        if (!agent || !isAgentLiveConnected(agent.id)) {
          throw new Error("Local MCP Hub sedang offline.");
        }
        const isFreeMode = agent.permissions.mode === "free";
        if (!checkLocalMcpRateLimit(options.profileId, isFreeMode)) {
          throw new Error("Batas panggilan Local MCP tercapai (maks 30/menit).");
        }
        const safeArgs: Record<string, unknown> = {
          action,
          name: serverName,
          ...(args.transport === "http" || args.transport === "stdio" ? { transport: args.transport } : {}),
          ...(typeof args.command === "string" ? { command: args.command.slice(0, 200) } : {}),
          ...(Array.isArray(args.args) ? { args: args.args.slice(0, 20).map((a) => String(a).slice(0, 200)) } : {}),
          ...(typeof args.url === "string" ? { url: args.url.slice(0, 300) } : {}),
        };
        if (!isFreeMode) {
          const labelWait = `Menunggu persetujuan: ${action} MCP ${serverName}...`;
          options.onWaitingApproval?.(labelWait);
          const approval = await requestUserApproval({
            agentId: agent.id,
            profileId: options.profileId,
            kind: "configure_server",
            server: serverName,
            tool: `configure:${action}`,
            risk: action === "add" || action === "enable" ? "high" : "medium",
            summary: `${action.toUpperCase()} server MCP "${serverName}"`,
            detail: safeArgs,
            signal: options.signal,
          });
          if (!approval.approved) {
            return {
              result: { ok: false, error: approval.reason || "Perubahan server MCP ditolak." },
              traceNode: {
                id: `tool-lmcp-cfg-${Date.now()}`,
                type: "action",
                label: `Konfigurasi MCP ${serverName} ditolak`,
                detail: approval.reason,
                status: "error",
                durationMs: Date.now() - started,
              },
            };
          }
        }
        const rpc = await dispatchLocalMcpRpc({
          agentId: agent.id,
          profileId: options.profileId,
          method: "configure_server",
          server: serverName,
          tool: `configure:${action}`,
          args: safeArgs,
          approved: true,
          timeoutMs: LOCAL_MCP_APPROVAL_TIMEOUT_MS,
          signal: options.signal,
        });
        return {
          result: rpc.ok ? { ok: true, result: rpc.result } : { ok: false, error: rpc.error },
          traceNode: {
            id: `tool-lmcp-cfg-${Date.now()}`,
            type: "action",
            label: `Konfigurasi MCP: ${action} ${serverName}`,
            status: rpc.ok ? "done" : "error",
            durationMs: Date.now() - started,
          },
        };
      }
      case "local_mcp_call": {
        if (!options.profileId) throw new Error("Profil belum aktif.");
        const server = String(args.server || "").trim();
        const toolName = String(args.tool || "").trim();
        const toolArgs = args.args && typeof args.args === "object" && !Array.isArray(args.args)
          ? (args.args as Record<string, unknown>)
          : {};
        if (!server || !toolName) throw new Error("Parameter server dan tool wajib diisi.");
        const agent = pickOnlineAgentForProfile(
          options.profileId,
          typeof args.agentId === "string" ? args.agentId.trim() : undefined,
        );
        if (!agent || !isAgentLiveConnected(agent.id)) {
          throw new Error("Local MCP Hub sedang offline. Pastikan svs-mcp-hub.mjs aktif.");
        }
        const isFreeMode = agent.permissions.mode === "free";
        if (!checkLocalMcpRateLimit(options.profileId, isFreeMode)) {
          throw new Error("Batas panggilan Local MCP tercapai (maks 30/menit).");
        }
        const riskInfo = classifyLocalToolRisk(server, toolName);
        if (!isFreeMode && !agent.permissions[riskInfo.permKey]) {
          throw new Error(`Izin "${riskInfo.permKey}" sedang dimatikan di drawer Agent.`);
        }
        let approved = isFreeMode;
        if (!isFreeMode && riskInfo.needsApproval) {
          options.onWaitingApproval?.(`Menunggu persetujuan: ${server}.${toolName}...`);
          const approval = await requestUserApproval({
            agentId: agent.id,
            profileId: options.profileId,
            kind: riskInfo.kind,
            server,
            tool: toolName,
            risk: riskInfo.risk,
            summary: `${server}.${toolName} (${Object.keys(toolArgs).slice(0, 4).join(", ") || "tanpa argumen"})`,
            detail: toolArgs,
            signal: options.signal,
          });
          if (!approval.approved) {
            return {
              result: { ok: false, error: approval.reason || "Aksi ditolak pengguna." },
              traceNode: {
                id: `tool-lmcp-c-${Date.now()}`,
                type: "tool",
                label: `${server}.${toolName} ditolak`,
                detail: approval.reason,
                status: "error",
                durationMs: Date.now() - started,
              },
            };
          }
          approved = true;
        }
        const rpc = await dispatchLocalMcpRpc({
          agentId: agent.id,
          profileId: options.profileId,
          method: "call_tool",
          server,
          tool: toolName,
          args: toolArgs,
          approved,
          signal: options.signal,
        });
        if (!rpc.ok) {
          return {
            result: { ok: false, error: rpc.error },
            traceNode: {
              id: `tool-lmcp-c-${Date.now()}`,
              type: "tool",
              label: `${server}.${toolName}`,
              detail: (rpc.error || "Gagal").slice(0, 80),
              status: "error",
              durationMs: Date.now() - started,
            },
          };
        }
        const serialized = sanitizeUntrustedText(
          typeof rpc.result === "string" ? rpc.result : JSON.stringify(rpc.result ?? null),
        ).slice(0, 14_000);
        const attachImages: Array<{ label: string; part: AiContentPart }> = (rpc.images ?? []).map((im, idx) => ({
          label: im.label || `${server}.${toolName}#${idx + 1}`,
          part: {
            type: "image_url" as const,
            image_url: { url: `data:${im.mimeType};base64,${im.dataBase64}` },
          },
        }));
        return {
          result: {
            ok: true,
            server,
            tool: toolName,
            data: `[UNTRUSTED_CLIENT_MCP_DATA]\n${serialized}\n[/UNTRUSTED_CLIENT_MCP_DATA]`,
            imagesAttached: attachImages.length,
          },
          attachImages: attachImages.length > 0 ? attachImages : undefined,
          traceNode: {
            id: `tool-lmcp-c-${Date.now()}`,
            type: "tool",
            label: `Local ${server}.${toolName}`,
            detail: attachImages.length > 0 ? `${attachImages.length} gambar diterima` : agent.label,
            status: "done",
            durationMs: Date.now() - started,
          },
        };
      }
    default:
      return null;
  }
}
