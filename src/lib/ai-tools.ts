import "server-only";
import {
  executeProjectStudioTool,
  PROJECT_STUDIO_TOOL_NAMES,
} from "@/lib/ai-tools/project-studio-tools";
import { executeWebTool } from "@/lib/ai-tools/handlers-web";
import { executeIgTool } from "@/lib/ai-tools/handlers-ig";
import { executeStudioTool } from "@/lib/ai-tools/handlers-studio";
import { executeLocalMcpTool } from "@/lib/ai-tools/handlers-local-mcp";
import type { AiToolExecOptions, ToolExecResult } from "@/lib/ai-tools/types";

export { AI_TOOL_DEFINITIONS } from "@/lib/ai-tools/definitions";
export {
  extractIgShortcode,
  extractAllUrls,
  isPinterestUrl,
  extractAllIgShortcodes,
  allowIgEmbedLookup,
  allowWebFetchLookup,
  safeTraceUrl,
} from "@/lib/ai-tools/helpers";
export type { AiToolDefinition, AiToolExecOptions, ToolExecResult } from "@/lib/ai-tools/types";

export async function executeAiTool(
  name: string,
  args: Record<string, unknown>,
  options: AiToolExecOptions = {},
): Promise<ToolExecResult> {
  const started = Date.now();
  try {
    const res =
      (await executeWebTool(name, args, options, started)) ??
      (await executeIgTool(name, args, options, started)) ??
      (await executeStudioTool(name, args, options, started)) ??
      (await executeLocalMcpTool(name, args, options, started));
    if (res) return res;

    if (PROJECT_STUDIO_TOOL_NAMES.has(name)) {
      return await executeProjectStudioTool(name, args, {
        activeProfile: options.activeProfile,
        activeProjectId: options.activeProjectId,
        signal: options.signal,
      });
    }
    throw new Error(`Tool tidak dikenal: ${name}`);
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Gagal menjalankan tool.";
    return {
      result: { ok: false, error: msg },
      traceNode: {
        id: `tool-err-${name}-${Date.now()}`,
        type: "tool",
        label: `Tool ${name} gagal`,
        detail: msg.slice(0, 80),
        status: "error",
        durationMs: Date.now() - started,
      },
    };
  }
}
