import "server-only";
import { promises as fs } from "node:fs";

const AI_URL = process.env.AISTUDIO_BASE_URL || "http://127.0.0.1:2048";
const MODELS = ["gemini-4-hydrogen", "gemini-helium", "gemini-3.8-flash"] as const;
export type LocalAiModelId = (typeof MODELS)[number];

let keyCache: string | null = null;
let modelCursor = 0;

async function readProxyKey(): Promise<string> {
  if (process.env.AISTUDIO_API_KEY) return process.env.AISTUDIO_API_KEY;
  if (keyCache !== null) return keyCache;
  try {
    const raw = await fs.readFile("/home/arya/aistudio2api/.env", "utf8");
    const line = raw.split(/\r?\n/).find((l) => l.trim().startsWith("PROXY_API_KEY="));
    if (line) {
      keyCache = line.slice(line.indexOf("=") + 1).trim().replace(/^["']|["']$/g, "");
      return keyCache;
    }
  } catch {
    // Offline or missing local proxy env
  }
  keyCache = "";
  return "";
}

export async function checkAiHealth(): Promise<{ online: boolean; models: string[] }> {
  const apiKey = await readProxyKey();
  if (!apiKey) return { online: false, models: [] };
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 3000);
  try {
    const res = await fetch(`${AI_URL}/v1/models`, {
      headers: { Authorization: `Bearer ${apiKey}` },
      signal: ctrl.signal,
      cache: "no-store",
    });
    if (!res.ok) return { online: false, models: [] };
    const data = (await res.json()) as { data?: Array<{ id?: string }> };
    const ids = (data.data ?? [])
      .map((m) => m.id ?? "")
      .filter((id): id is LocalAiModelId => (MODELS as readonly string[]).includes(id));
    return { online: ids.length > 0, models: ids };
  } catch {
    return { online: false, models: [] };
  } finally {
    clearTimeout(timer);
  }
}

export type AiThinkingLevel = "minimal" | "low" | "medium" | "high" | "extra_high";

export const MODEL_THINKING_LEVELS: Record<LocalAiModelId, AiThinkingLevel[]> = {
  "gemini-4-hydrogen": ["low", "medium", "high", "extra_high"],
  "gemini-helium": ["minimal", "low", "medium", "high", "extra_high"],
  "gemini-3.8-flash": ["minimal", "low", "medium", "high"],
};

export async function listAiModelCapabilities(): Promise<
  Array<{ id: LocalAiModelId; name: string; thinkingLevels: AiThinkingLevel[]; defaultThinking: AiThinkingLevel }>
> {
  const fallback: Array<{
    id: LocalAiModelId;
    name: string;
    thinkingLevels: AiThinkingLevel[];
    defaultThinking: AiThinkingLevel;
  }> = [
    {
      id: "gemini-4-hydrogen",
      name: "Gemini 4 Hydrogen",
      thinkingLevels: ["low", "medium", "high", "extra_high"],
      defaultThinking: "medium",
    },
    {
      id: "gemini-helium",
      name: "Gemini Helium",
      thinkingLevels: ["minimal", "low", "medium", "high", "extra_high"],
      defaultThinking: "medium",
    },
    {
      id: "gemini-3.8-flash",
      name: "Gemini 3.8 Flash",
      thinkingLevels: ["minimal", "low", "medium", "high"],
      defaultThinking: "medium",
    },
  ];
  const apiKey = await readProxyKey();
  if (!apiKey) return fallback;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 3000);
  try {
    const res = await fetch(`${AI_URL}/v1/models`, {
      headers: { Authorization: `Bearer ${apiKey}` },
      signal: ctrl.signal,
      cache: "no-store",
    });
    if (!res.ok) return fallback;
    const data = (await res.json()) as {
      data?: Array<{
        id?: string;
        name?: string;
        thinking_levels?: string[];
        default_thinking_level?: string;
      }>;
    };
    const allowed = new Set<AiThinkingLevel>(["minimal", "low", "medium", "high", "extra_high"]);
    const out = fallback.map((base) => {
      const hit = (data.data ?? []).find((m) => m.id === base.id);
      if (!hit) return base;
      const levels = (hit.thinking_levels ?? []).filter((l): l is AiThinkingLevel =>
        allowed.has(l as AiThinkingLevel),
      );
      const def =
        hit.default_thinking_level && allowed.has(hit.default_thinking_level as AiThinkingLevel)
          ? (hit.default_thinking_level as AiThinkingLevel)
          : base.defaultThinking;
      return {
        id: base.id,
        name: hit.name || base.name,
        thinkingLevels: levels.length > 0 ? levels : base.thinkingLevels,
        defaultThinking: def,
      };
    });
    return out;
  } catch {
    return fallback;
  } finally {
    clearTimeout(timer);
  }
}

export async function askLocalAiText(
  messages: Array<{ role: "system" | "user" | "assistant"; content: string }>,
  mode: "auto" | "offline" = "auto",
  thinkingLevel: AiThinkingLevel = "medium",
): Promise<{ text: string; model: string } | null> {
  if (mode === "offline") return null;
  const apiKey = await readProxyKey();
  if (!apiKey) return null;

  for (let attempt = 0; attempt < MODELS.length; attempt++) {
    const model = MODELS[(modelCursor + attempt) % MODELS.length];
    const allowedLevels = MODEL_THINKING_LEVELS[model];
    const effectiveThinking = allowedLevels.includes(thinkingLevel) ? thinkingLevel : "low";
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 30000);
    try {
      const res = await fetch(`${AI_URL}/v1/chat/completions`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${apiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          model,
          thinking: effectiveThinking,
          max_tokens: 2048,
          temperature: 0.4,
          messages,
        }),
        signal: ctrl.signal,
        cache: "no-store",
      });
      if (!res.ok) continue;
      const payload = (await res.json()) as {
        choices?: Array<{ message?: { content?: string } }>;
      };
      const text = payload.choices?.[0]?.message?.content?.trim() ?? "";
      if (!text) continue;
      modelCursor = (modelCursor + attempt + 1) % MODELS.length;
      return { text, model };
    } catch {
      continue;
    } finally {
      clearTimeout(timer);
    }
  }
  return null;
}

export type LocalAiModelOption = "auto" | LocalAiModelId | "offline";

export type AiContentPart =
  | { type: "text"; text: string }
  | { type: "image_url"; image_url: { url: string } };

export interface AiToolCall {
  id: string;
  type: "function";
  function: {
    name: string;
    arguments: string;
  };
  extra_content?: unknown;
}

export async function askLocalAiWithTools<T>(options: {
  systemPrompt: string;
  userPrompt: string | AiContentPart[];
  tools: Array<{ type: "function"; function: { name: string; description: string; parameters: Record<string, unknown> } }>;
  onToolCall: (name: string, args: Record<string, unknown>) => Promise<unknown>;
  mode?: LocalAiModelOption;
  thinkingLevel?: AiThinkingLevel;
  maxRounds?: number;
}): Promise<{
  data: T | null;
  rawText: string;
  model: string;
  reasoning?: string;
  durationMs: number;
  thinking: AiThinkingLevel;
  toolCallCount: number;
} | null> {
  const mode = options.mode ?? "auto";
  if (mode === "offline") return null;
  const apiKey = await readProxyKey();
  if (!apiKey) return null;

  const thinkingLevel = options.thinkingLevel ?? "medium";
  const maxRounds = Math.min(Math.max(options.maxRounds ?? 3, 1), 4);
  const candidates: LocalAiModelId[] =
    mode !== "auto" && (MODELS as readonly string[]).includes(mode)
      ? [mode as LocalAiModelId]
      : Array.from({ length: MODELS.length }, (_, i) => MODELS[(modelCursor + i) % MODELS.length]);

  for (let attempt = 0; attempt < candidates.length; attempt++) {
    const model = candidates[attempt];
    const allowedLevels = MODEL_THINKING_LEVELS[model];
    const effectiveThinking = allowedLevels.includes(thinkingLevel) ? thinkingLevel : "low";
    const startedAt = Date.now();
    const timeoutMs = effectiveThinking === "extra_high" ? 65000 : 45000;
    // Overall deadline prevents multi-round tool loops from hanging > 90s
    const overallDeadline = startedAt + Math.max(timeoutMs + 25000, 90000);

    const messages: Array<Record<string, unknown>> = [
      { role: "system", content: options.systemPrompt },
      { role: "user", content: options.userPrompt },
    ];
    let lastReasoning = "";
    let toolCallCount = 0;

    try {
      for (let round = 0; round <= maxRounds; round++) {
        const remainingMs = overallDeadline - Date.now();
        if (remainingMs <= 1500) {
          throw new Error("Overall AI deadline exceeded");
        }
        const ctrl = new AbortController();
        const timer = setTimeout(() => ctrl.abort(), Math.min(timeoutMs, remainingMs));
        let payload: {
          choices?: Array<{
            message?: {
              role?: string;
              content?: string | null;
              reasoning_content?: string;
              tool_calls?: AiToolCall[];
            };
          }>;
        };
        try {
          const res = await fetch(`${AI_URL}/v1/chat/completions`, {
            method: "POST",
            headers: {
              Authorization: `Bearer ${apiKey}`,
              "Content-Type": "application/json",
            },
            body: JSON.stringify({
              model,
              thinking: effectiveThinking,
              max_tokens: 4096,
              temperature: 0.4,
              messages,
              tools: options.tools,
              tool_choice: round < maxRounds ? "auto" : "none",
            }),
            signal: ctrl.signal,
            cache: "no-store",
          });
          if (!res.ok) {
            if (res.status === 429 || res.status >= 500) {
              throw new Error(`HTTP ${res.status}`);
            }
            console.error(`[ai] ${model} failed with HTTP ${res.status}`);
            break;
          }
          payload = (await res.json()) as typeof payload;
        } finally {
          clearTimeout(timer);
        }

        const msg = payload.choices?.[0]?.message;
        if (!msg) throw new Error("Empty message");
        if (msg.reasoning_content?.trim()) {
          lastReasoning = msg.reasoning_content.trim();
        }

        const calls = Array.isArray(msg.tool_calls) ? msg.tool_calls : [];
        if (calls.length > 0 && round < maxRounds) {
          // Preserve extra_content (thought_signature) required by Gemini tool loop
          const executedCalls = calls.slice(0, 4);
          messages.push({
            role: "assistant",
            content: msg.content ?? null,
            tool_calls: executedCalls,
          });
          for (const call of executedCalls) {
            let parsedArgs: Record<string, unknown> = {};
            try {
              const tmp = JSON.parse(call.function.arguments || "{}");
              if (tmp && typeof tmp === "object" && !Array.isArray(tmp)) {
                parsedArgs = tmp as Record<string, unknown>;
              }
            } catch {
              parsedArgs = {};
            }
            const toolResult = await options.onToolCall(call.function.name, parsedArgs);
            toolCallCount += 1;
            messages.push({
              role: "tool",
              tool_call_id: call.id,
              name: call.function.name,
              content: JSON.stringify(toolResult).slice(0, 12000),
            });
          }
          continue;
        }

        const rawContent = (msg.content ?? "").trim();
        if (!rawContent) throw new Error("Empty final reply");
        let parsed: T | null = null;
        try {
          const cleaned = rawContent
            .replace(/^```(?:json)?\s*/i, "")
            .replace(/\s*```$/, "")
            .trim();
          const firstBrace = cleaned.indexOf("{");
          const lastBrace = cleaned.lastIndexOf("}");
          if (firstBrace !== -1 && lastBrace !== -1) {
            parsed = JSON.parse(cleaned.slice(firstBrace, lastBrace + 1)) as T;
          }
        } catch {
          parsed = null;
        }
        if (mode === "auto") {
          modelCursor = (modelCursor + attempt + 1) % MODELS.length;
        }
        return {
          data: parsed,
          rawText: rawContent,
          model,
          reasoning: lastReasoning || undefined,
          durationMs: Date.now() - startedAt,
          thinking: effectiveThinking,
          toolCallCount,
        };
      }
    } catch (err) {
      console.error("[ai:tools] attempt error:", err instanceof Error ? err.message : err);
      continue;
    }
  }
  return null;
}

export async function askLocalAiJson<T>(
  systemPrompt: string,
  userPrompt: string | AiContentPart[],
  mode: LocalAiModelOption = "auto",
  thinkingLevel: AiThinkingLevel = "medium",
): Promise<{ data: T; model: string; reasoning?: string; durationMs: number; thinking: AiThinkingLevel } | null> {
  if (mode === "offline") return null;
  const apiKey = await readProxyKey();
  if (!apiKey) return null;

  const candidates: LocalAiModelId[] =
    mode !== "auto" && (MODELS as readonly string[]).includes(mode)
      ? [mode as LocalAiModelId]
      : Array.from({ length: MODELS.length }, (_, i) => MODELS[(modelCursor + i) % MODELS.length]);

  for (let attempt = 0; attempt < candidates.length; attempt++) {
    const model = candidates[attempt];
    const allowedLevels = MODEL_THINKING_LEVELS[model];
    const effectiveThinking = allowedLevels.includes(thinkingLevel) ? thinkingLevel : "low";
    const startedAt = Date.now();
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), effectiveThinking === "extra_high" ? 60000 : 40000);
    try {
      const res = await fetch(`${AI_URL}/v1/chat/completions`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${apiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          model,
          thinking: effectiveThinking,
          max_tokens: 4096,
          temperature: 0.4,
          messages: [
            { role: "system", content: systemPrompt },
            { role: "user", content: userPrompt },
          ],
        }),
        signal: ctrl.signal,
        cache: "no-store",
      });
      if (!res.ok) {
        if (res.status === 429 || res.status >= 500) continue;
        console.error(`[ai:json] ${model} failed with HTTP ${res.status}`);
        break;
      }
      const payload = (await res.json()) as {
        choices?: Array<{ message?: { content?: string; reasoning_content?: string } }>;
      };
      const messageObj = payload.choices?.[0]?.message;
      const rawContent = messageObj?.content?.trim() ?? "";
      if (!rawContent) continue;
      const cleaned = rawContent
        .replace(/^```(?:json)?\s*/i, "")
        .replace(/\s*```$/, "")
        .trim();
      const firstBrace = cleaned.indexOf("{");
      const lastBrace = cleaned.lastIndexOf("}");
      if (firstBrace === -1 || lastBrace === -1) continue;
      const parsed = JSON.parse(cleaned.slice(firstBrace, lastBrace + 1)) as T;
      if (mode === "auto") {
        modelCursor = (modelCursor + attempt + 1) % MODELS.length;
      }
      const reasoning = messageObj?.reasoning_content?.trim() || undefined;
      return {
        data: parsed,
        model,
        reasoning,
        durationMs: Date.now() - startedAt,
        thinking: effectiveThinking,
      };
    } catch (err) {
      console.error("[ai:json] attempt error:", err instanceof Error ? err.message : err);
      continue;
    } finally {
      clearTimeout(timer);
    }
  }
  return null;
}
