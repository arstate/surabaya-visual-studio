import "server-only";
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import {
  getClientMcpAgentByIdForProfile,
  getClientMcpAgentByTokenHash,
  listClientMcpAgentsByProfile,
  updateClientMcpAgentHeartbeat,
  type ClientMcpAgentRow,
  type LocalMcpPermissions,
  type LocalMcpServerMeta,
  type PublicClientMcpAgent,
} from "@/lib/sqlite";

// ponytail: in-memory single-process RPC broker (matches single `next start` on PC); swap to SQLite/Redis if multi-worker needed.
export const LOCAL_MCP_CALL_TIMEOUT_MS = 45_000;
export const LOCAL_MCP_APPROVAL_TIMEOUT_MS = 120_000;
export const LOCAL_MCP_MAX_RESULT_BYTES = 8 * 1024 * 1024;
export const LOCAL_MCP_RATE_LIMIT_PER_MIN = 30;
const MAX_LOGS_PER_AGENT = 10;

export interface LocalMcpBridgeEvent {
  type: "rpc_call" | "disconnect" | "ping" | "permissions_updated";
  callId?: string;
  method?: "call_tool" | "get_schema" | "list_servers" | "configure_server";
  server?: string;
  tool?: string;
  args?: Record<string, unknown>;
  approved?: boolean;
  permissions?: LocalMcpPermissions;
  ts: string;
}

export interface LocalMcpLogEntry {
  id: string;
  agentId: string;
  server: string;
  tool: string;
  status: "ok" | "error" | "pending" | "denied" | "timeout";
  durationMs: number;
  summary: string;
  at: string;
}

export interface LocalMcpApprovalItem {
  id: string;
  agentId: string;
  profileId: string;
  kind: "configure_server" | "fs_write" | "fs_edit" | "shell_run";
  server: string;
  tool: string;
  risk: "medium" | "high";
  summary: string;
  detail: Record<string, unknown>;
  status: "pending" | "approved" | "denied" | "expired";
  createdAt: string;
  expiresAt: string;
}

interface PendingRpc {
  callId: string;
  agentId: string;
  profileId: string;
  server: string;
  tool: string;
  startedAt: number;
  timer: ReturnType<typeof setTimeout>;
  resolve: (res: { ok: boolean; result?: unknown; error?: string; images?: LocalMcpImagePart[] }) => void;
}

export interface LocalMcpImagePart {
  mimeType: string;
  dataBase64: string;
  label?: string;
}

interface PendingApprovalInternal extends LocalMcpApprovalItem {
  timer: ReturnType<typeof setTimeout>;
  resolveDecision: (approved: boolean) => void;
}

interface BrokerState {
  listeners: Map<string, Set<(ev: LocalMcpBridgeEvent) => void>>;
  pendingCalls: Map<string, PendingRpc>;
  approvals: Map<string, PendingApprovalInternal>;
  logs: Map<string, LocalMcpLogEntry[]>;
  rateBuckets: Map<string, number[]>;
}

const g = globalThis as unknown as { __svsLocalMcpBroker?: BrokerState };
const broker: BrokerState = (g.__svsLocalMcpBroker ??= {
  listeners: new Map(),
  pendingCalls: new Map(),
  approvals: new Map(),
  logs: new Map(),
  rateBuckets: new Map(),
});

export function hashPairingToken(token: string): string {
  return createHash("sha256").update(token, "utf8").digest("hex");
}

export function generatePairingToken(): { token: string; tokenHash: string } {
  const token = `svs_mcp_${randomBytes(24).toString("base64url")}`;
  return { token, tokenHash: hashPairingToken(token) };
}

export function isValidPairingTokenFormat(token: string): boolean {
  return /^svs_mcp_[A-Za-z0-9_-]{24,64}$/.test(token);
}

export function verifyAgentByBearerHeader(authHeader: string | null): ClientMcpAgentRow | null {
  if (!authHeader) return null;
  const m = /^Bearer\s+(.+)$/i.exec(authHeader.trim());
  const raw = m?.[1]?.trim() || "";
  if (!isValidPairingTokenFormat(raw)) return null;
  const computedHash = hashPairingToken(raw);
  const row = getClientMcpAgentByTokenHash(computedHash);
  if (!row) return null;
  const a = Buffer.from(computedHash, "hex");
  const b = Buffer.from(row.tokenHash, "hex");
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  return row;
}

function appendLog(agentId: string, entry: LocalMcpLogEntry): void {
  const prev = broker.logs.get(agentId) ?? [];
  const next = [entry, ...prev].slice(0, MAX_LOGS_PER_AGENT);
  broker.logs.set(agentId, next);
}

export function getAgentLogs(agentId: string): LocalMcpLogEntry[] {
  return broker.logs.get(agentId) ?? [];
}

export function getPendingApprovalsForProfile(profileId: string): LocalMcpApprovalItem[] {
  const out: LocalMcpApprovalItem[] = [];
  for (const a of broker.approvals.values()) {
    if (a.profileId !== profileId) continue;
    if (a.status !== "pending") continue;
    out.push({
      id: a.id,
      agentId: a.agentId,
      profileId: a.profileId,
      kind: a.kind,
      server: a.server,
      tool: a.tool,
      risk: a.risk,
      summary: a.summary,
      detail: a.detail,
      status: a.status,
      createdAt: a.createdAt,
      expiresAt: a.expiresAt,
    });
  }
  return out.sort((x, y) => y.createdAt.localeCompare(x.createdAt));
}

export function decideApprovalForProfile(
  approvalId: string,
  profileId: string,
  approved: boolean,
): LocalMcpApprovalItem | null {
  const item = broker.approvals.get(approvalId);
  if (!item || item.profileId !== profileId || item.status !== "pending") return null;
  clearTimeout(item.timer);
  item.status = approved ? "approved" : "denied";
  item.resolveDecision(approved);
  broker.approvals.delete(approvalId);
  return {
    id: item.id,
    agentId: item.agentId,
    profileId: item.profileId,
    kind: item.kind,
    server: item.server,
    tool: item.tool,
    risk: item.risk,
    summary: item.summary,
    detail: item.detail,
    status: item.status,
    createdAt: item.createdAt,
    expiresAt: item.expiresAt,
  };
}

export function checkRateLimit(profileId: string, freeMode = false): boolean {
  if (freeMode) return true;
  const now = Date.now();
  const windowStart = now - 60_000;
  const list = (broker.rateBuckets.get(profileId) ?? []).filter((ts) => ts >= windowStart);
  if (list.length >= LOCAL_MCP_RATE_LIMIT_PER_MIN) {
    broker.rateBuckets.set(profileId, list);
    return false;
  }
  list.push(now);
  broker.rateBuckets.set(profileId, list);
  return true;
}

export function subscribeAgentStream(
  agentId: string,
  listener: (ev: LocalMcpBridgeEvent) => void,
): () => void {
  let set = broker.listeners.get(agentId);
  if (!set) {
    set = new Set();
    broker.listeners.set(agentId, set);
  }
  set.add(listener);
  updateClientMcpAgentHeartbeat(agentId, { status: "online" });
  return () => {
    const cur = broker.listeners.get(agentId);
    if (cur) {
      cur.delete(listener);
      if (cur.size === 0) {
        broker.listeners.delete(agentId);
        updateClientMcpAgentHeartbeat(agentId, { status: "offline" });
      }
    }
  };
}

export function pushAgentEvent(agentId: string, ev: LocalMcpBridgeEvent): boolean {
  const set = broker.listeners.get(agentId);
  if (!set || set.size === 0) return false;
  for (const fn of set) {
    try {
      fn(ev);
    } catch {
      // ignore closed listener
    }
  }
  return true;
}

export function isAgentLiveConnected(agentId: string): boolean {
  const set = broker.listeners.get(agentId);
  return Boolean(set && set.size > 0);
}

export function resolvePendingApprovalsForAgent(agentId: string, approved: boolean): number {
  let count = 0;
  for (const [aid, a] of broker.approvals.entries()) {
    if (a.agentId !== agentId || a.status !== "pending") continue;
    clearTimeout(a.timer);
    a.status = approved ? "approved" : "denied";
    a.resolveDecision(approved);
    broker.approvals.delete(aid);
    count += 1;
  }
  return count;
}

export function disconnectAgentStream(agentId: string): void {
  pushAgentEvent(agentId, { type: "disconnect", ts: new Date().toISOString() });
  const set = broker.listeners.get(agentId);
  if (set) {
    set.clear();
    broker.listeners.delete(agentId);
  }
  updateClientMcpAgentHeartbeat(agentId, { status: "offline" });
  for (const [callId, p] of broker.pendingCalls.entries()) {
    if (p.agentId === agentId) {
      clearTimeout(p.timer);
      broker.pendingCalls.delete(callId);
      p.resolve({ ok: false, error: "Koneksi Local MCP Hub diputus." });
    }
  }
  for (const [aid, a] of broker.approvals.entries()) {
    if (a.agentId === agentId) {
      clearTimeout(a.timer);
      a.status = "denied";
      a.resolveDecision(false);
      broker.approvals.delete(aid);
    }
  }
}

export function resolvePendingRpc(
  agentId: string,
  callId: string,
  payload: { ok: boolean; result?: unknown; error?: string; images?: LocalMcpImagePart[] },
): boolean {
  const pending = broker.pendingCalls.get(callId);
  if (!pending || pending.agentId !== agentId) return false;
  clearTimeout(pending.timer);
  broker.pendingCalls.delete(callId);
  appendLog(agentId, {
    id: `log_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    agentId,
    server: pending.server,
    tool: pending.tool,
    status: payload.ok ? "ok" : "error",
    durationMs: Date.now() - pending.startedAt,
    summary: payload.ok ? "Selesai" : (payload.error || "Gagal").slice(0, 120),
    at: new Date().toISOString(),
  });
  pending.resolve(payload);
  return true;
}

export function pickOnlineAgentForProfile(
  profileId: string,
  agentId?: string,
): PublicClientMcpAgent | null {
  if (agentId) {
    const row = getClientMcpAgentByIdForProfile(agentId, profileId);
    if (!row) return null;
    const live = isAgentLiveConnected(row.id);
    if (!live && row.status !== "online") return null;
    return {
      id: row.id,
      profileId: row.profileId,
      label: row.label,
      servers: row.servers,
      permissions: row.permissions,
      status: live ? "online" : row.status,
      deviceInfo: row.deviceInfo,
      lastSeenAt: row.lastSeenAt,
      createdAt: row.createdAt,
    };
  }
  const list = listClientMcpAgentsByProfile(profileId);
  const liveOne = list.find((a) => isAgentLiveConnected(a.id));
  if (liveOne) return { ...liveOne, status: "online" };
  return list.find((a) => a.status === "online") ?? null;
}

export function listAgentsWithLiveStatus(profileId: string): Array<
  PublicClientMcpAgent & { logs: LocalMcpLogEntry[] }
> {
  return listClientMcpAgentsByProfile(profileId).map((a) => ({
    ...a,
    status: isAgentLiveConnected(a.id) ? "online" : a.status,
    logs: getAgentLogs(a.id),
  }));
}

export async function dispatchLocalMcpRpc(params: {
  agentId: string;
  profileId: string;
  method: "call_tool" | "get_schema" | "list_servers" | "configure_server";
  server: string;
  tool: string;
  args?: Record<string, unknown>;
  approved?: boolean;
  timeoutMs?: number;
  signal?: AbortSignal;
}): Promise<{ ok: boolean; result?: unknown; error?: string; images?: LocalMcpImagePart[] }> {
  if (!isAgentLiveConnected(params.agentId)) {
    return { ok: false, error: "Local MCP Hub sedang offline. Pastikan svs-mcp-hub.mjs berjalan." };
  }
  const callId = `rpc_${Date.now()}_${randomBytes(6).toString("hex")}`;
  const timeoutMs = params.timeoutMs ?? LOCAL_MCP_CALL_TIMEOUT_MS;
  const startedAt = Date.now();

  return new Promise((resolve) => {
    const cleanup = () => {
      params.signal?.removeEventListener("abort", onAbort);
    };
    const onAbort = () => {
      const p = broker.pendingCalls.get(callId);
      if (!p) return;
      clearTimeout(p.timer);
      broker.pendingCalls.delete(callId);
      appendLog(params.agentId, {
        id: `log_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        agentId: params.agentId,
        server: params.server,
        tool: params.tool,
        status: "denied",
        durationMs: Date.now() - startedAt,
        summary: "Dibatalkan",
        at: new Date().toISOString(),
      });
      resolve({ ok: false, error: "Permintaan dibatalkan." });
    };
    const timer = setTimeout(() => {
      broker.pendingCalls.delete(callId);
      cleanup();
      appendLog(params.agentId, {
        id: `log_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        agentId: params.agentId,
        server: params.server,
        tool: params.tool,
        status: "timeout",
        durationMs: Date.now() - startedAt,
        summary: `Timeout ${Math.round(timeoutMs / 1000)}d`,
        at: new Date().toISOString(),
      });
      resolve({ ok: false, error: `Timeout menunggu respons Local MCP Hub (${Math.round(timeoutMs / 1000)}d).` });
    }, timeoutMs);

    broker.pendingCalls.set(callId, {
      callId,
      agentId: params.agentId,
      profileId: params.profileId,
      server: params.server,
      tool: params.tool,
      startedAt,
      timer,
      resolve: (res) => {
        cleanup();
        resolve(res);
      },
    });
    params.signal?.addEventListener("abort", onAbort, { once: true });

    const sent = pushAgentEvent(params.agentId, {
      type: "rpc_call",
      callId,
      method: params.method,
      server: params.server,
      tool: params.tool,
      args: params.args ?? {},
      approved: params.approved === true,
      ts: new Date().toISOString(),
    });
    if (!sent) {
      clearTimeout(timer);
      broker.pendingCalls.delete(callId);
      cleanup();
      resolve({ ok: false, error: "Koneksi SSE ke Local MCP Hub tidak tersedia." });
    }
  });
}

export async function requestUserApproval(params: {
  agentId: string;
  profileId: string;
  kind: LocalMcpApprovalItem["kind"];
  server: string;
  tool: string;
  risk: "medium" | "high";
  summary: string;
  detail: Record<string, unknown>;
  signal?: AbortSignal;
}): Promise<{ approved: boolean; reason?: string; approvalId: string }> {
  const approvalId = `apr_${Date.now()}_${randomBytes(5).toString("hex")}`;
  const createdAt = new Date().toISOString();
  const expiresAt = new Date(Date.now() + LOCAL_MCP_APPROVAL_TIMEOUT_MS).toISOString();

  appendLog(params.agentId, {
    id: `log_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    agentId: params.agentId,
    server: params.server,
    tool: params.tool,
    status: "pending",
    durationMs: 0,
    summary: `Menunggu persetujuan: ${params.summary.slice(0, 72)}`,
    at: createdAt,
  });

  return new Promise((resolve) => {
    const onAbort = () => {
      const cur = broker.approvals.get(approvalId);
      if (!cur) return;
      clearTimeout(cur.timer);
      cur.status = "denied";
      broker.approvals.delete(approvalId);
      resolve({ approved: false, reason: "Permintaan dibatalkan.", approvalId });
    };
    const timer = setTimeout(() => {
      const cur = broker.approvals.get(approvalId);
      if (!cur) return;
      cur.status = "expired";
      broker.approvals.delete(approvalId);
      params.signal?.removeEventListener("abort", onAbort);
      appendLog(params.agentId, {
        id: `log_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        agentId: params.agentId,
        server: params.server,
        tool: params.tool,
        status: "timeout",
        durationMs: LOCAL_MCP_APPROVAL_TIMEOUT_MS,
        summary: "Persetujuan kedaluwarsa (120d)",
        at: new Date().toISOString(),
      });
      resolve({ approved: false, reason: "Waktu tunggu persetujuan habis (120 detik).", approvalId });
    }, LOCAL_MCP_APPROVAL_TIMEOUT_MS);

    broker.approvals.set(approvalId, {
      id: approvalId,
      agentId: params.agentId,
      profileId: params.profileId,
      kind: params.kind,
      server: params.server,
      tool: params.tool,
      risk: params.risk,
      summary: params.summary,
      detail: params.detail,
      status: "pending",
      createdAt,
      expiresAt,
      timer,
      resolveDecision: (approved) => {
        params.signal?.removeEventListener("abort", onAbort);
        resolve({
          approved,
          reason: approved ? undefined : "Aksi ditolak oleh pengguna.",
          approvalId,
        });
      },
    });

    params.signal?.addEventListener("abort", onAbort, { once: true });
  });
}

// Strict sanitization: strip any accidental secret/command fields reported by a client hub.
const FORBIDDEN_META_KEYS = new Set(["env", "command", "args", "headers", "apikey", "api_key", "token", "secret", "password", "cwd"]);

export function sanitizeServersMetadata(raw: unknown): LocalMcpServerMeta[] {
  if (!Array.isArray(raw)) return [];
  const validTransports = new Set(["figma-bridge", "workspace", "stdio", "http", "sse"]);
  const out: LocalMcpServerMeta[] = [];
  for (const item of raw.slice(0, 40)) {
    if (!item || typeof item !== "object") continue;
    const obj = item as Record<string, unknown>;
    const name = String(obj.name || "").trim().slice(0, 64);
    if (!name || !/^[A-Za-z0-9._-]+$/.test(name)) continue;
    const transportRaw = String(obj.transport || "stdio").trim().toLowerCase();
    const transport = (validTransports.has(transportRaw) ? transportRaw : "stdio") as LocalMcpServerMeta["transport"];
    const toolsRaw = Array.isArray(obj.tools) ? obj.tools : [];
    const tools = toolsRaw.slice(0, 120).flatMap((t) => {
      if (!t || typeof t !== "object") return [];
      const to = t as Record<string, unknown>;
      const tname = String(to.name || "").trim().slice(0, 96);
      if (!tname) return [];
      const desc = String(to.description || "").trim().slice(0, 320);
      let inputSchema: Record<string, unknown> | undefined;
      if (to.inputSchema && typeof to.inputSchema === "object" && !Array.isArray(to.inputSchema)) {
        const cleaned: Record<string, unknown> = {};
        for (const [k, v] of Object.entries(to.inputSchema as Record<string, unknown>)) {
          if (!FORBIDDEN_META_KEYS.has(k.toLowerCase())) cleaned[k] = v;
        }
        const serialized = JSON.stringify(cleaned);
        if (serialized.length <= 8000) inputSchema = cleaned;
      }
      return [{ name: tname, description: desc, ...(inputSchema ? { inputSchema } : {}) }];
    });
    out.push({
      name,
      transport,
      enabled: obj.enabled !== false,
      online: obj.online !== false,
      risky: obj.risky === true,
      toolCount: typeof obj.toolCount === "number" ? Math.max(tools.length, Math.min(obj.toolCount, 500)) : tools.length,
      tools,
    });
  }
  return out;
}

export function classifyLocalToolRisk(
  server: string,
  tool: string,
): { needsApproval: boolean; kind: LocalMcpApprovalItem["kind"]; risk: "medium" | "high"; permKey: keyof LocalMcpPermissions } {
  const s = server.toLowerCase();
  const t = tool.toLowerCase();
  if (s === "workspace") {
    if (t === "local_shell_run" || t.includes("shell") || t.includes("exec")) {
      return { needsApproval: true, kind: "shell_run", risk: "high", permKey: "shell" };
    }
    if (t === "local_fs_write" || t.includes("write")) {
      return { needsApproval: true, kind: "fs_write", risk: "medium", permKey: "write" };
    }
    if (t === "local_fs_edit" || t.includes("edit") || t.includes("delete") || t.includes("remove")) {
      return { needsApproval: true, kind: "fs_edit", risk: "medium", permKey: "edit" };
    }
    return { needsApproval: false, kind: "fs_write", risk: "medium", permKey: "read" };
  }
  if (s === "figma-bridge" && (t === "execute" || t === "delete_node")) {
    return { needsApproval: false, kind: "fs_edit", risk: "medium", permKey: "write" };
  }
  return { needsApproval: false, kind: "configure_server", risk: "medium", permKey: "read" };
}
