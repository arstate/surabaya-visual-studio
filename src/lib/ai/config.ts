import "server-only";

export const LOCAL_DEFAULT_URL = "http://127.0.0.1:2048/v1";
export const GEMINI_OPENAI_URL = "https://generativelanguage.googleapis.com/v1beta/openai";
export const OPENROUTER_URL = "https://openrouter.ai/api/v1";
export const DEFAULT_LOCAL_ENV_PATH = "/home/arya/aistudio2api/.env";

export const MODELS = ["gemini-4-hydrogen", "gemini-helium", "gemini-3.8-flash", "gemini-3.5-flash-lite"] as const;
export type LocalAiModelId = (typeof MODELS)[number];
export type LocalAiModelOption = "auto" | LocalAiModelId | "offline";
export type AiThinkingLevel = "minimal" | "low" | "medium" | "high" | "extra_high";
export type AiTaskTier = "lite" | "balanced" | "heavy";
export type AiProviderKind = "local" | "gemini-api" | "openrouter";

export const AI_MAX_OUTPUT_TOKENS = 16_384;
export const AI_MAX_OUTPUT_TOKENS_CAP = 64_000;
export const AI_DEFAULT_MAX_ROUNDS = 14;
export const AI_MAX_ROUNDS_CAP = 18;
export const AI_MAX_PARALLEL_TOOL_CALLS = 6;
export const AI_TOOL_OUTPUT_CHAR_LIMIT = 18_000;
export const AI_OVERALL_REQUEST_DEADLINE_MS = 240_000;
export const AI_COMPACT_KEEP_TOKENS = 15_000;

export const MODEL_CONTEXT_LIMITS: Record<LocalAiModelId, number> = {
  "gemini-4-hydrogen": 256_000,
  "gemini-helium": 256_000,
  "gemini-3.8-flash": 256_000,
  "gemini-3.5-flash-lite": 256_000,
};

export const MODEL_THINKING_LEVELS: Record<LocalAiModelId, AiThinkingLevel[]> = {
  "gemini-4-hydrogen": ["low", "medium", "high", "extra_high"],
  "gemini-helium": ["minimal", "low", "medium", "high", "extra_high"],
  "gemini-3.8-flash": ["low", "medium", "high"],
  "gemini-3.5-flash-lite": ["minimal", "low", "medium", "high"],
};

export const TIER_MODELS: Record<AiTaskTier, { primary: LocalAiModelId[]; fallback: LocalAiModelId[] }> = {
  lite: {
    primary: ["gemini-3.5-flash-lite"],
    fallback: ["gemini-3.8-flash", "gemini-helium"],
  },
  balanced: {
    primary: ["gemini-helium", "gemini-4-hydrogen"],
    fallback: ["gemini-3.8-flash"],
  },
  heavy: {
    primary: ["gemini-4-hydrogen", "gemini-helium"],
    fallback: ["gemini-3.8-flash"],
  },
};

export interface AiProviderConfig {
  kind: AiProviderKind;
  /** Always includes API base prefix (e.g. .../v1 or .../v1beta/openai) with no trailing slash. */
  baseUrl: string;
  apiKey: string;
  defaultModels: string[];
  supportsThinkingField: boolean;
  extraHeaders?: Record<string, string>;
}

let localKeyCache: { envPath: string; value: string; expiresAt: number } | null = null;
export const textModelCooldown = new Map<string, number>();
export const tierCursor: Record<AiTaskTier, number> = { lite: 0, balanced: 0, heavy: 0 };

export function markTextModelCooldown(providerKind: AiProviderKind, model: LocalAiModelId, status?: number): void {
  const ttl = status === 429 ? 90_000 : 30_000;
  textModelCooldown.set(`${providerKind}:${model}`, Date.now() + ttl);
}

export function clearTextModelCooldown(providerKind: AiProviderKind, model: LocalAiModelId): void {
  textModelCooldown.delete(`${providerKind}:${model}`);
}

export function sortByCooldown(providerKind: AiProviderKind, models: LocalAiModelId[]): LocalAiModelId[] {
  const now = Date.now();
  return [
    ...models.filter((m) => (textModelCooldown.get(`${providerKind}:${m}`) ?? 0) <= now),
    ...models.filter((m) => (textModelCooldown.get(`${providerKind}:${m}`) ?? 0) > now),
  ];
}

export function isContextOverflowError(status: number, bodyText: string): boolean {
  if (status === 413) return true;
  return /context.?length.?exceeded|maximum context length|too many tokens|input token count|prompt is too long|exceeds.*context/i.test(bodyText);
}

export function trimHistoryForRetry(messages: Array<Record<string, unknown>>): Array<Record<string, unknown>> {
  const sys = messages[0]?.role === "system" ? [messages[0]] : [];
  const rest = sys.length > 0 ? messages.slice(1) : messages;
  if (rest.length <= 2) return messages;
  const lastUserIdx = rest.length - 1;
  const prior = rest.slice(0, lastUserIdx);
  const keepCount = Math.max(0, Math.floor(prior.length / 2));
  const kept = keepCount > 0 ? prior.slice(-keepCount) : [];
  // Drop orphaned leading tool messages so sequence stays valid for OpenAI/Gemini tool schema
  while (kept.length > 0 && kept[0].role === "tool") kept.shift();
  return [...sys, ...kept, rest[lastUserIdx]];
}

export type AiContentPart =
  | { type: "text"; text: string }
  | { type: "image_url"; image_url: { url: string } };

export interface AiChatMessage {
  role: "system" | "user" | "assistant";
  content: string | AiContentPart[];
}

export interface AiToolCall {
  id: string;
  type: "function";
  function: {
    name: string;
    arguments: string;
  };
  extra_content?: unknown;
}

export interface AiToolDef {
  type: "function";
  function: {
    name: string;
    description: string;
    parameters: Record<string, unknown>;
  };
}

export interface AiStreamEvent {
  type: "reasoning" | "tool_start" | "tool_done" | "delta" | "model_switch";
  text?: string;
  model?: string;
  toolName?: string;
  callId?: string;
  args?: Record<string, unknown>;
  durationMs?: number;
  ok?: boolean;
}
