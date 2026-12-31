import "server-only";
import {
  AI_TOOL_OUTPUT_CHAR_LIMIT,
  type AiChatMessage,
  type AiContentPart,
  type AiStreamEvent,
  type AiToolCall,
} from "./config";

export function safeSlice(str: string, maxUnits: number): string {
  if (str.length <= maxUnits) return str;
  let end = Math.max(0, maxUnits);
  // Avoid splitting a UTF-16 surrogate pair
  if (end > 0) {
    const code = str.charCodeAt(end - 1);
    if (code >= 0xd800 && code <= 0xdbff) {
      end -= 1;
    }
  }
  return str.slice(0, end);
}

export function serializeToolOutput(value: unknown, maxChars = AI_TOOL_OUTPUT_CHAR_LIMIT): string {
  const safeLimit = Math.max(128, maxChars);
  const preserveOkFalse =
    Boolean(value && typeof value === "object" && !Array.isArray(value) && (value as { ok?: unknown }).ok === false);

  const safeCompact = (v: unknown, depth: number, strCap: number): unknown => {
    if (v === null || v === undefined) return v;
    if (typeof v === "string") {
      return v.length > strCap
        ? `${safeSlice(v, strCap)}…[dipotong ${v.length - strCap} char]`
        : v;
    }
    if (typeof v !== "object") return v;
    if (depth >= 5) return "[objek dalam]";
    if (Array.isArray(v)) {
      const limit = depth <= 2 ? 15 : 8;
      const sliced = v.slice(0, limit).map((item) => safeCompact(item, depth + 1, strCap));
      if (v.length > limit) {
        return [...sliced, { _truncated: `${v.length - limit} item lain disembunyikan` }];
      }
      return sliced;
    }
    const out: Record<string, unknown> = {};
    for (const [k, val] of Object.entries(v as Record<string, unknown>)) {
      out[k] = safeCompact(val, depth + 1, strCap);
    }
    return out;
  };

  let raw = "";
  try {
    raw = JSON.stringify(value ?? null);
  } catch {
    return JSON.stringify({ ok: false, error: "Hasil tool tidak dapat diserialisasi." });
  }
  if (raw.length <= safeLimit) return raw;

  const strCap = Math.min(1800, Math.max(120, Math.floor(safeLimit / 4)));
  const compactStr = JSON.stringify(safeCompact(value, 0, strCap));
  if (compactStr.length <= safeLimit) return compactStr;

  // Iteratively shrink preview so final JSON-escaped string is strictly <= safeLimit
  let lo = 0;
  let hi = Math.min(compactStr.length, safeLimit);
  let best = JSON.stringify({
    ok: !preserveOkFalse,
    truncated: true,
    originalLength: raw.length,
    preview: "",
  });
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const candidate = JSON.stringify({
      ok: !preserveOkFalse,
      truncated: true,
      originalLength: raw.length,
      preview: safeSlice(compactStr, mid),
    });
    if (candidate.length <= safeLimit) {
      best = candidate;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  return best;
}

export function tryParseJsonObject<T>(rawContent: string): T | null {
  try {
    const cleaned = rawContent
      .replace(/^```(?:json)?\s*/i, "")
      .replace(/\s*```$/, "")
      .trim();
    if (!cleaned.startsWith("{") || !cleaned.endsWith("}")) return null;
    const parsed = JSON.parse(cleaned);
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      return parsed as T;
    }
    return null;
  } catch {
    return null;
  }
}

export function safeParseToolArgs(raw: string): Record<string, unknown> {
  if (!raw || !raw.trim()) return {};
  try {
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>;
    }
    return {};
  } catch {
    return {};
  }
}

export interface MergedToolCallDelta {
  id: string;
  type: "function";
  function: { name: string; arguments: string };
  extra_content?: unknown;
}

export interface CompletionRoundResult {
  content: string;
  reasoning: string;
  toolCalls: AiToolCall[];
}

export async function consumeChatCompletionSse(
  res: Response,
  onEvent?: (ev: AiStreamEvent) => void,
  signal?: AbortSignal,
): Promise<CompletionRoundResult> {
  const reader = res.body?.getReader();
  if (!reader) {
    throw new Error("Stream body kosong.");
  }
  const decoder = new TextDecoder();
  let buffer = "";
  let content = "";
  let reasoning = "";
  const tcMap = new Map<number, MergedToolCallDelta>();
  const idToIdx = new Map<string, number>();
  let lastActiveIdx: number | null = null;
  let nextSyntheticIdx = 0;

  const processLine = (rawLine: string) => {
    if (signal?.aborted) return;
    const line = rawLine.trim();
    if (!line.startsWith("data:")) return;
    const data = line.slice(5).trim();
    if (!data || data === "[DONE]") return;
    let chunk: {
      error?: string | { message?: string; code?: string | number };
      choices?: Array<{
        delta?: {
          content?: string | null;
          reasoning_content?: string | null;
          tool_calls?: Array<{
            index?: number;
            id?: string;
            type?: string;
            function?: { name?: string; arguments?: string };
            extra_content?: unknown;
          }>;
        };
        message?: {
          content?: string | null;
          reasoning_content?: string | null;
          tool_calls?: AiToolCall[];
        };
      }>;
    };
    try {
      chunk = JSON.parse(data) as typeof chunk;
    } catch {
      return;
    }
    if (chunk.error) {
      const errMsg =
        typeof chunk.error === "string"
          ? chunk.error
          : chunk.error.message || `Stream error (${chunk.error.code ?? "unknown"})`;
      throw new Error(errMsg);
    }
    const choice = chunk.choices?.[0];
    if (!choice) return;
    const delta = choice.delta;
    if (delta) {
      if (typeof delta.reasoning_content === "string" && delta.reasoning_content) {
        reasoning += delta.reasoning_content;
        onEvent?.({ type: "reasoning", text: delta.reasoning_content });
      }
      if (typeof delta.content === "string" && delta.content) {
        content += delta.content;
        onEvent?.({ type: "delta", text: delta.content });
      }
      if (Array.isArray(delta.tool_calls)) {
        for (const tc of delta.tool_calls) {
          let idx: number;
          if (typeof tc.index === "number" && Number.isInteger(tc.index) && tc.index >= 0) {
            idx = tc.index;
          } else if (tc.id && idToIdx.has(tc.id)) {
            idx = idToIdx.get(tc.id)!;
          } else if (!tc.id && !tc.function?.name && tc.function?.arguments && lastActiveIdx !== null) {
            idx = lastActiveIdx;
          } else {
            while (tcMap.has(nextSyntheticIdx)) nextSyntheticIdx += 1;
            idx = nextSyntheticIdx;
            nextSyntheticIdx += 1;
          }
          lastActiveIdx = idx;
          if (tc.id) idToIdx.set(tc.id, idx);

          const prev = tcMap.get(idx) ?? {
            id: tc.id || `call_${idx}`,
            type: "function",
            function: { name: "", arguments: "" },
          };
          if (tc.id) prev.id = tc.id;
          if (tc.function?.name) prev.function.name += tc.function.name;
          if (tc.function?.arguments) prev.function.arguments += tc.function.arguments;
          if (tc.extra_content != null) prev.extra_content = tc.extra_content;
          tcMap.set(idx, prev);
        }
      }
    } else if (choice.message) {
      if (choice.message.reasoning_content) {
        reasoning += choice.message.reasoning_content;
        onEvent?.({ type: "reasoning", text: choice.message.reasoning_content });
      }
      if (choice.message.content) {
        content += choice.message.content;
        onEvent?.({ type: "delta", text: choice.message.content });
      }
      if (Array.isArray(choice.message.tool_calls)) {
        choice.message.tool_calls.forEach((tc, i) => {
          const name = tc.function?.name ?? "";
          if (!name.trim()) return;
          tcMap.set(i, {
            id: tc.id || `call_${i}`,
            type: "function",
            function: { name, arguments: tc.function?.arguments || "" },
            ...(tc.extra_content != null ? { extra_content: tc.extra_content } : {}),
          });
        });
      }
    }
  };

  let completed = false;
  try {
    while (true) {
      if (signal?.aborted) break;
      const { value, done } = await reader.read();
      if (done || signal?.aborted) break;
      buffer += decoder.decode(value, { stream: true });
      let nlIdx: number;
      while ((nlIdx = buffer.indexOf("\n")) !== -1) {
        if (signal?.aborted) break;
        const line = buffer.slice(0, nlIdx);
        buffer = buffer.slice(nlIdx + 1);
        processLine(line);
      }
    }
    if (!signal?.aborted) {
      buffer += decoder.decode();
      if (buffer.trim()) {
        for (const line of buffer.split(/\r?\n/)) {
          if (signal?.aborted) break;
          processLine(line);
        }
      }
      completed = true;
    }
  } finally {
    if (!completed) {
      await reader.cancel().catch(() => undefined);
    }
  }

  return { content, reasoning, toolCalls: normalizeToolCalls(Array.from(tcMap.entries()).sort((a, b) => a[0] - b[0]).map(([, tc]) => tc)) };
}

export function normalizeToolCalls(rawCalls: unknown): AiToolCall[] {
  if (!Array.isArray(rawCalls)) return [];
  const usedIds = new Set<string>();
  const out: AiToolCall[] = [];
  for (let pos = 0; pos < rawCalls.length; pos++) {
    const tc = rawCalls[pos] as Partial<AiToolCall> | null | undefined;
    const name = typeof tc?.function?.name === "string" ? tc.function.name.trim() : "";
    if (!name) continue;
    const args = typeof tc?.function?.arguments === "string" ? tc.function.arguments : "{}";
    let id = typeof tc?.id === "string" && tc.id.trim() ? tc.id.trim() : `call_${pos}`;
    if (usedIds.has(id)) id = `${id}_${pos}`;
    usedIds.add(id);
    out.push({
      id,
      type: "function",
      function: { name, arguments: args },
      ...(tc?.extra_content != null ? { extra_content: tc.extra_content } : {}),
    });
  }
  return out;
}

export function buildConversationMessages(
  systemPrompt: string,
  historyMessages: AiChatMessage[] | undefined,
  userPrompt: string | AiContentPart[],
): Array<Record<string, unknown>> {
  const out: Array<Record<string, unknown>> = [{ role: "system", content: systemPrompt }];
  if (Array.isArray(historyMessages)) {
    for (const m of historyMessages) {
      if (m.role !== "user" && m.role !== "assistant") continue;
      if (typeof m.content === "string" && !m.content.trim()) continue;
      if (Array.isArray(m.content) && m.content.length === 0) continue;
      out.push({ role: m.role, content: m.content });
    }
  }
  out.push({ role: "user", content: userPrompt });
  return out;
}

export function withDeadlineAndAbort<T>(
  promise: Promise<T>,
  timeoutMs: number,
  signal?: AbortSignal,
): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    if (signal?.aborted) {
      reject(new Error("Permintaan dibatalkan."));
      return;
    }
    const timer = setTimeout(() => {
      cleanup();
      reject(new Error("Waktu eksekusi tool habis."));
    }, Math.max(500, timeoutMs));
    const onAbort = () => {
      cleanup();
      reject(new Error("Permintaan dibatalkan."));
    };
    const cleanup = () => {
      clearTimeout(timer);
      signal?.removeEventListener("abort", onAbort);
    };
    signal?.addEventListener("abort", onAbort, { once: true });
    promise.then(
      (val) => {
        cleanup();
        resolve(val);
      },
      (err) => {
        cleanup();
        reject(err);
      },
    );
  });
}

export interface AiToolCallResult {
  output: unknown;
  attachImages?: Array<{ label: string; part: AiContentPart }>;
  stopLoop?: boolean;
}
