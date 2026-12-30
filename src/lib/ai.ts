import "server-only";
import { promises as fs } from "node:fs";

const LOCAL_DEFAULT_URL = "http://127.0.0.1:2048/v1";
const GEMINI_OPENAI_URL = "https://generativelanguage.googleapis.com/v1beta/openai";
const OPENROUTER_URL = "https://openrouter.ai/api/v1";
const DEFAULT_LOCAL_ENV_PATH = "/home/arya/aistudio2api/.env";

const MODELS = ["gemini-4-hydrogen", "gemini-helium", "gemini-3.8-flash", "gemini-3.5-flash-lite"] as const;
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

const TIER_MODELS: Record<AiTaskTier, { primary: LocalAiModelId[]; fallback: LocalAiModelId[] }> = {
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
const textModelCooldown = new Map<string, number>();
const tierCursor: Record<AiTaskTier, number> = { lite: 0, balanced: 0, heavy: 0 };

function markTextModelCooldown(providerKind: AiProviderKind, model: LocalAiModelId, status?: number): void {
  const ttl = status === 429 ? 90_000 : 30_000;
  textModelCooldown.set(`${providerKind}:${model}`, Date.now() + ttl);
}

function clearTextModelCooldown(providerKind: AiProviderKind, model: LocalAiModelId): void {
  textModelCooldown.delete(`${providerKind}:${model}`);
}

function sortByCooldown(providerKind: AiProviderKind, models: LocalAiModelId[]): LocalAiModelId[] {
  const now = Date.now();
  return [
    ...models.filter((m) => (textModelCooldown.get(`${providerKind}:${m}`) ?? 0) <= now),
    ...models.filter((m) => (textModelCooldown.get(`${providerKind}:${m}`) ?? 0) > now),
  ];
}

function isContextOverflowError(status: number, bodyText: string): boolean {
  if (status === 413) return true;
  return /context.?length.?exceeded|maximum context length|too many tokens|input token count|prompt is too long|exceeds.*context/i.test(bodyText);
}

function trimHistoryForRetry(messages: Array<Record<string, unknown>>): Array<Record<string, unknown>> {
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

function isLoopbackHost(hostname: string): boolean {
  return hostname === "127.0.0.1" || hostname === "localhost" || hostname === "[::1]";
}

function normalizeRemoteHttpsUrl(raw: string | undefined, fallback: string): string | null {
  const candidate = (raw || fallback).trim().replace(/\/+$/, "");
  try {
    const parsed = new URL(candidate);
    if (parsed.search || parsed.hash || parsed.username || parsed.password) return null;
    if (parsed.protocol === "https:") return candidate;
    if (parsed.protocol === "http:" && isLoopbackHost(parsed.hostname)) return candidate;
    return null;
  } catch {
    return null;
  }
}

function normalizeLocalBaseUrl(raw?: string): string | null {
  const safe = normalizeRemoteHttpsUrl(raw, LOCAL_DEFAULT_URL);
  if (!safe) return null;
  return /\/(?:v\d+(?:alpha|beta)?|openai)$/i.test(safe) ? safe : `${safe}/v1`;
}

async function readLocalProxyKey(): Promise<string> {
  const envKey = (process.env.AISTUDIO_API_KEY || "").trim();
  if (envKey) return envKey;
  const envPath = (process.env.AISTUDIO_ENV_PATH || DEFAULT_LOCAL_ENV_PATH).trim();
  if (localKeyCache && localKeyCache.envPath === envPath && localKeyCache.expiresAt > Date.now()) {
    return localKeyCache.value;
  }
  try {
    const raw = await fs.readFile(envPath, "utf8");
    const line = raw.split(/\r?\n/).find((l) => l.trim().startsWith("PROXY_API_KEY="));
    if (line) {
      const val = line.slice(line.indexOf("=") + 1).trim().replace(/^["']|["']$/g, "");
      localKeyCache = { envPath, value: val, expiresAt: Date.now() + (val ? 60_000 : 15_000) };
      return val;
    }
  } catch {
    // Offline or missing local proxy env (expected on serverless / laptop handover)
  }
  // Short TTL for negative miss so starting/creating .env recovers without restart
  localKeyCache = { envPath, value: "", expiresAt: Date.now() + 15_000 };
  return "";
}

function mapModelForProvider(model: LocalAiModelId, provider: AiProviderConfig): string {
  if (provider.kind === "local") return model;
  if (provider.kind === "gemini-api") {
    const map: Record<LocalAiModelId, string> = {
      "gemini-4-hydrogen": process.env.GEMINI_MODEL_PRIMARY || "gemini-2.5-flash",
      "gemini-helium": process.env.GEMINI_MODEL_SECONDARY || "gemini-2.5-flash",
      "gemini-3.8-flash": process.env.GEMINI_MODEL_FLASH || "gemini-2.0-flash",
      "gemini-3.5-flash-lite": process.env.GEMINI_MODEL_LITE || "gemini-2.0-flash-lite",
    };
    return map[model];
  }
  const map: Record<LocalAiModelId, string> = {
    "gemini-4-hydrogen": process.env.OPENROUTER_MODEL_PRIMARY || "google/gemini-2.5-flash:free",
    "gemini-helium": process.env.OPENROUTER_MODEL_SECONDARY || "meta-llama/llama-3.3-70b-instruct:free",
    "gemini-3.8-flash": process.env.OPENROUTER_MODEL_FLASH || "google/gemini-2.0-flash-exp:free",
    "gemini-3.5-flash-lite": process.env.OPENROUTER_MODEL_LITE || "google/gemini-2.0-flash-exp:free",
  };
  return map[model];
}

// ponytail: thin 3-provider resolver so the same app runs on local aistudio2api or free serverless APIs.
export async function resolveAiProviders(): Promise<AiProviderConfig[]> {
  const forced = (process.env.AI_PROVIDER || "").trim().toLowerCase();

  const tryLocal = async (): Promise<AiProviderConfig | null> => {
    const key = await readLocalProxyKey();
    const baseUrl = normalizeLocalBaseUrl(process.env.AISTUDIO_BASE_URL);
    if (!key || !baseUrl) return null;
    return {
      kind: "local",
      baseUrl,
      apiKey: key,
      defaultModels: [...MODELS],
      supportsThinkingField: true,
    };
  };

  const tryGeminiApi = (): AiProviderConfig | null => {
    const key = (process.env.GEMINI_API_KEY || "").trim();
    const baseUrl = normalizeRemoteHttpsUrl(process.env.GEMINI_OPENAI_BASE_URL, GEMINI_OPENAI_URL);
    if (!key || !baseUrl) return null;
    return {
      kind: "gemini-api",
      baseUrl,
      apiKey: key,
      defaultModels: [...MODELS],
      supportsThinkingField: false,
    };
  };

  const tryOpenRouter = (): AiProviderConfig | null => {
    const key = (process.env.OPENROUTER_API_KEY || "").trim();
    const baseUrl = normalizeRemoteHttpsUrl(process.env.OPENROUTER_BASE_URL, OPENROUTER_URL);
    if (!key || !baseUrl) return null;
    const refHeader: Record<string, string> = {
      "X-Title": "Surabaya Visual Studio",
    };
    if (process.env.OPENROUTER_SITE_URL) {
      refHeader["HTTP-Referer"] = process.env.OPENROUTER_SITE_URL;
    }
    return {
      kind: "openrouter",
      baseUrl,
      apiKey: key,
      defaultModels: [...MODELS],
      supportsThinkingField: false,
      extraHeaders: refHeader,
    };
  };

  if (forced) {
    if (forced === "local") {
      const p = await tryLocal();
      return p ? [p] : [];
    }
    if (forced === "gemini-api" || forced === "gemini") {
      const p = tryGeminiApi();
      return p ? [p] : [];
    }
    if (forced === "openrouter") {
      const p = tryOpenRouter();
      return p ? [p] : [];
    }
    // Fail closed on typo / unknown AI_PROVIDER instead of routing prompts elsewhere
    return [];
  }

  const out: AiProviderConfig[] = [];
  const local = await tryLocal();
  if (local) out.push(local);
  const gemini = tryGeminiApi();
  if (gemini) out.push(gemini);
  const openrouter = tryOpenRouter();
  if (openrouter) out.push(openrouter);
  return out;
}

export async function resolveAiProvider(): Promise<AiProviderConfig | null> {
  const providers = await resolveAiProviders();
  return providers[0] ?? null;
}

function buildHeaders(provider: AiProviderConfig): Record<string, string> {
  return {
    Authorization: `Bearer ${provider.apiKey}`,
    "Content-Type": "application/json",
    ...(provider.extraHeaders ?? {}),
  };
}

function resolveCandidateModels(
  mode: LocalAiModelOption,
  tier: AiTaskTier = "heavy",
): LocalAiModelId[] {
  if (mode !== "auto" && (MODELS as readonly string[]).includes(mode)) {
    const primary = mode as LocalAiModelId;
    return [primary, ...MODELS.filter((m) => m !== primary)];
  }
  const cfg = TIER_MODELS[tier];
  const start = tierCursor[tier] % cfg.primary.length;
  const rotatedPrimary = Array.from(
    { length: cfg.primary.length },
    (_, i) => cfg.primary[(start + i) % cfg.primary.length],
  );
  return [...rotatedPrimary, ...cfg.fallback];
}

function advanceModelCursor(winningModel: LocalAiModelId, tier: AiTaskTier = "heavy"): void {
  const cfg = TIER_MODELS[tier];
  const idx = cfg.primary.indexOf(winningModel);
  if (idx >= 0) {
    tierCursor[tier] = (idx + 1) % cfg.primary.length;
  }
}

function resolveEffectiveThinking(
  model: LocalAiModelId,
  requested: AiThinkingLevel,
  mode: LocalAiModelOption,
  tier: AiTaskTier,
): AiThinkingLevel {
  let target = requested;
  // Auto-upgrade fallback 3.8-flash to high on balanced/heavy auto routing
  if (mode === "auto" && model === "gemini-3.8-flash" && (tier === "balanced" || tier === "heavy")) {
    target = "high";
  }
  return resolveThinkingForModel(model, target);
}

function resolveThinkingForModel(
  model: LocalAiModelId,
  requested: AiThinkingLevel,
): AiThinkingLevel {
  const allowed = MODEL_THINKING_LEVELS[model];
  if (allowed.includes(requested)) return requested;
  if (requested === "minimal" && allowed.includes("low")) return "low";
  if (requested === "extra_high" && allowed.includes("high")) return "high";
  return allowed.includes("medium") ? "medium" : allowed[0];
}

export async function checkAiHealth(): Promise<{ online: boolean; models: string[]; provider?: AiProviderKind }> {
  const providers = await resolveAiProviders();
  for (const provider of providers) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 3000);
    try {
      const probePath = provider.kind === "openrouter" ? "/auth/key" : "/models";
      const res = await fetch(`${provider.baseUrl}${probePath}`, {
        headers: buildHeaders(provider),
        signal: ctrl.signal,
        cache: "no-store",
      });
      if (!res.ok) {
        await res.body?.cancel().catch(() => undefined);
        continue;
      }
      if (provider.kind === "openrouter") {
        await res.body?.cancel().catch(() => undefined);
        return { online: true, models: [...MODELS], provider: provider.kind };
      }
      const data = (await res.json()) as { data?: Array<{ id?: string }> };
      if (!Array.isArray(data?.data)) continue;
      if (provider.kind !== "local") {
        return { online: true, models: [...MODELS], provider: provider.kind };
      }
      const ids = data.data
        .map((m) => m.id ?? "")
        .filter((id): id is LocalAiModelId => (MODELS as readonly string[]).includes(id));
      if (ids.length > 0) {
        return { online: true, models: ids, provider: provider.kind };
      }
    } catch {
      continue;
    } finally {
      clearTimeout(timer);
    }
  }
  return { online: false, models: [] };
}

export async function listAiModelCapabilities(): Promise<
  Array<{
    id: LocalAiModelId;
    name: string;
    thinkingLevels: AiThinkingLevel[];
    defaultThinking: AiThinkingLevel;
    contextLimit: number;
  }>
> {
  const fallback: Array<{
    id: LocalAiModelId;
    name: string;
    thinkingLevels: AiThinkingLevel[];
    defaultThinking: AiThinkingLevel;
    contextLimit: number;
  }> = [
    {
      id: "gemini-4-hydrogen",
      name: "Gemini 4 Hydrogen",
      thinkingLevels: ["low", "medium", "high", "extra_high"],
      defaultThinking: "medium",
      contextLimit: MODEL_CONTEXT_LIMITS["gemini-4-hydrogen"],
    },
    {
      id: "gemini-helium",
      name: "Gemini Helium",
      thinkingLevels: ["minimal", "low", "medium", "high", "extra_high"],
      defaultThinking: "medium",
      contextLimit: MODEL_CONTEXT_LIMITS["gemini-helium"],
    },
    {
      id: "gemini-3.8-flash",
      name: "Gemini 3.8 Flash",
      thinkingLevels: ["low", "medium", "high"],
      defaultThinking: "medium",
      contextLimit: MODEL_CONTEXT_LIMITS["gemini-3.8-flash"],
    },
    {
      id: "gemini-3.5-flash-lite",
      name: "Gemini 3.5 Flash Lite",
      thinkingLevels: ["minimal", "low", "medium", "high"],
      defaultThinking: "low",
      contextLimit: MODEL_CONTEXT_LIMITS["gemini-3.5-flash-lite"],
    },
  ];
  const provider = await resolveAiProvider();
  if (!provider) return fallback;
  if (provider.kind === "openrouter") {
    return fallback.map((base) => ({
      ...base,
      thinkingLevels: ["low", "medium"],
      defaultThinking: "low",
      contextLimit: 128_000,
    }));
  }
  if (provider.kind === "gemini-api") {
    return fallback.map((base) => ({
      ...base,
      thinkingLevels: ["low", "medium", "high"],
      defaultThinking: "medium",
      contextLimit: MODEL_CONTEXT_LIMITS[base.id],
    }));
  }
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 3000);
  try {
    const res = await fetch(`${provider.baseUrl}/models`, {
      headers: buildHeaders(provider),
      signal: ctrl.signal,
      cache: "no-store",
    });
    if (!res.ok) {
      void res.body?.cancel().catch(() => undefined);
      return fallback;
    }
    const data = (await res.json()) as {
      data?: Array<{
        id?: string;
        name?: string;
        thinking_levels?: string[];
        default_thinking_level?: string;
        input_token_limit?: number;
      }>;
    };
    const allowed = new Set<AiThinkingLevel>(["minimal", "low", "medium", "high", "extra_high"]);
    return fallback.map((base) => {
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
        contextLimit:
          typeof hit.input_token_limit === "number" && hit.input_token_limit > 0
            ? Math.min(hit.input_token_limit, MODEL_CONTEXT_LIMITS[base.id])
            : base.contextLimit,
      };
    });
  } catch {
    return fallback;
  } finally {
    clearTimeout(timer);
  }
}

export async function askLocalAiText(
  messages: Array<{ role: "system" | "user" | "assistant"; content: string }>,
  mode: LocalAiModelOption = "auto",
  thinkingLevel: AiThinkingLevel = "medium",
  signal?: AbortSignal,
  options?: { tier?: AiTaskTier; maxTokens?: number },
): Promise<{ text: string; model: string } | null> {
  if (mode === "offline" || signal?.aborted) return null;
  const providers = await resolveAiProviders();
  if (providers.length === 0) return null;

  const tier = options?.tier ?? "heavy";
  const maxTokens = Math.min(Math.max(options?.maxTokens ?? 8192, 512), AI_MAX_OUTPUT_TOKENS_CAP);
  const baseCandidates = resolveCandidateModels(mode, tier);
  for (const provider of providers) {
    const candidates = sortByCooldown(provider.kind, baseCandidates);
    for (const model of candidates) {
      if (signal?.aborted) return null;
      const wireModel = mapModelForProvider(model, provider);
      const effectiveThinking = resolveEffectiveThinking(model, thinkingLevel, mode, tier);
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 45000);
      const onOuterAbort = () => ctrl.abort();
      signal?.addEventListener("abort", onOuterAbort, { once: true });
      try {
        const body: Record<string, unknown> = {
          model: wireModel,
          max_tokens: maxTokens,
          temperature: 0.4,
          messages,
        };
        if (provider.supportsThinkingField) body.thinking = effectiveThinking;
        const res = await fetch(`${provider.baseUrl}/chat/completions`, {
          method: "POST",
          headers: buildHeaders(provider),
          body: JSON.stringify(body),
          signal: ctrl.signal,
          cache: "no-store",
        });
        if (!res.ok) {
          void res.body?.cancel().catch(() => undefined);
          if (res.status === 401 || res.status === 403) break;
          markTextModelCooldown(provider.kind, model, res.status);
          continue;
        }
        const payload = (await res.json()) as {
          choices?: Array<{ message?: { content?: string } }>;
        };
        const text = payload.choices?.[0]?.message?.content?.trim() ?? "";
        if (!text) continue;
        clearTextModelCooldown(provider.kind, model);
        if (mode === "auto") advanceModelCursor(model, tier);
        return { text, model };
      } catch {
        markTextModelCooldown(provider.kind, model);
        continue;
      } finally {
        clearTimeout(timer);
        signal?.removeEventListener("abort", onOuterAbort);
      }
    }
  }
  return null;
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

function safeSlice(str: string, maxUnits: number): string {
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

function tryParseJsonObject<T>(rawContent: string): T | null {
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

function safeParseToolArgs(raw: string): Record<string, unknown> {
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

interface MergedToolCallDelta {
  id: string;
  type: "function";
  function: { name: string; arguments: string };
  extra_content?: unknown;
}

interface CompletionRoundResult {
  content: string;
  reasoning: string;
  toolCalls: AiToolCall[];
}

async function consumeChatCompletionSse(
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

function normalizeToolCalls(rawCalls: unknown): AiToolCall[] {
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

function buildConversationMessages(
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

function withDeadlineAndAbort<T>(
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
}

export async function streamLocalAiWithTools<T = Record<string, unknown>>(options: {
  systemPrompt: string;
  historyMessages?: AiChatMessage[];
  userPrompt: string | AiContentPart[];
  tools: AiToolDef[];
  onToolCall: (
    name: string,
    args: Record<string, unknown>,
    callId: string,
    signal?: AbortSignal,
  ) => Promise<unknown | AiToolCallResult>;
  onEvent?: (ev: AiStreamEvent) => void;
  signal?: AbortSignal;
  mode?: LocalAiModelOption;
  tier?: AiTaskTier;
  thinkingLevel?: AiThinkingLevel;
  maxRounds?: number;
  maxTokens?: number;
  stream?: boolean;
}): Promise<{
  data: T | null;
  rawText: string;
  model: string;
  provider: AiProviderKind;
  reasoning?: string;
  durationMs: number;
  thinking: AiThinkingLevel;
  toolCallCount: number;
} | null> {
  const mode = options.mode ?? "auto";
  const tier = options.tier ?? "heavy";
  if (mode === "offline") return null;
  const providers = await resolveAiProviders();
  if (providers.length === 0) return null;

  const thinkingLevel = options.thinkingLevel ?? "medium";
  const maxRounds = Math.min(Math.max(options.maxRounds ?? AI_DEFAULT_MAX_ROUNDS, 1), AI_MAX_ROUNDS_CAP);
  const maxTokens = Math.min(Math.max(options.maxTokens ?? AI_MAX_OUTPUT_TOKENS, 1024), AI_MAX_OUTPUT_TOKENS_CAP);
  const baseCandidates = resolveCandidateModels(mode, tier);
  const useStream = options.stream ?? Boolean(options.onEvent);
  // Shared overall deadline across all providers/attempts so worst-case never stalls 6+ minutes
  const requestStart = Date.now();
  const overallDeadline = requestStart + AI_OVERALL_REQUEST_DEADLINE_MS;
  let globalAttempt = 0;

  for (const provider of providers) {
    const candidates = sortByCooldown(provider.kind, baseCandidates);
    for (const model of candidates) {
      if (options.signal?.aborted) return null;
      if (overallDeadline - Date.now() <= 2000) return null;

      const wireModel = mapModelForProvider(model, provider);
      const effectiveThinking = resolveEffectiveThinking(model, thinkingLevel, mode, tier);
      const startedAt = Date.now();
      const perRoundTimeoutMs = effectiveThinking === "extra_high" ? 110_000 : 90_000;

      if (globalAttempt > 0) {
        options.onEvent?.({ type: "model_switch", model });
      }
      globalAttempt += 1;

      let messages = buildConversationMessages(
        options.systemPrompt,
        options.historyMessages,
        options.userPrompt,
      );
      let didOverflowRetry = false;
      let lastReasoning = "";
      let accumulatedContent = "";
      let toolCallCount = 0;
      let emittedTextInAttempt = false;
      let needsRoundSeparator = false;

      const appendRoundContent = (chunk: string) => {
        const trimmed = chunk.trim();
        if (!trimmed) return;
        if (!accumulatedContent) {
          accumulatedContent = trimmed;
          return;
        }
        // Avoid duplicating if the model echoed the entire previous round text verbatim
        if (trimmed === accumulatedContent || trimmed.startsWith(accumulatedContent)) {
          accumulatedContent = trimmed;
          return;
        }
        if (accumulatedContent.includes(trimmed)) return;
        accumulatedContent = `${accumulatedContent}\n\n${trimmed}`;
      };

      try {
        for (let round = 0; round <= maxRounds; round++) {
          if (options.signal?.aborted) return null;
          const remainingMs = overallDeadline - Date.now();
          if (remainingMs <= 1500) {
            throw new Error("Overall AI deadline exceeded");
          }

          const ctrl = new AbortController();
          const timer = setTimeout(() => ctrl.abort(), Math.min(perRoundTimeoutMs, remainingMs));
          const onOuterAbort = () => ctrl.abort();
          options.signal?.addEventListener("abort", onOuterAbort, { once: true });

          let roundResult: CompletionRoundResult;
          try {
            const body: Record<string, unknown> = {
              model: wireModel,
              max_tokens: maxTokens,
              temperature: 0.4,
              messages,
              stream: useStream,
            };
            if (options.tools.length > 0) {
              body.tools = options.tools;
              body.tool_choice = round < maxRounds ? "auto" : "none";
            }
            if (provider.supportsThinkingField) body.thinking = effectiveThinking;

            const res = await fetch(`${provider.baseUrl}/chat/completions`, {
              method: "POST",
              headers: buildHeaders(provider),
              body: JSON.stringify(body),
              signal: ctrl.signal,
              cache: "no-store",
            });
            if (!res.ok) {
              const errText = await res.text().catch(() => "");
              if (!didOverflowRetry && isContextOverflowError(res.status, errText)) {
                const trimmed = trimHistoryForRetry(messages);
                if (trimmed.length < messages.length) {
                  didOverflowRetry = true;
                  messages = trimmed;
                  round -= 1;
                  continue;
                }
              }
              if (res.status === 401 || res.status === 403) {
                console.error(`[ai:stream] ${provider.kind} auth error HTTP ${res.status}`);
                // Break inner model loop to try next provider
                throw Object.assign(new Error(`AUTH_${res.status}`), { switchProvider: true });
              }
              markTextModelCooldown(provider.kind, model, res.status);
              throw new Error(`HTTP ${res.status}`);
            }

            const ct = res.headers.get("content-type") || "";
            if (useStream && ct.includes("text/event-stream")) {
              roundResult = await consumeChatCompletionSse(
                res,
                (ev) => {
                  if (ctrl.signal.aborted || options.signal?.aborted) return;
                  if (ev.type === "delta" && ev.text && ev.text.trim().length > 0) {
                    emittedTextInAttempt = true;
                    if (needsRoundSeparator) {
                      needsRoundSeparator = false;
                      options.onEvent?.({ type: "delta", text: "\n\n" });
                    }
                  }
                  options.onEvent?.(ev);
                },
                ctrl.signal,
              );
            } else {
              const payload = (await res.json()) as {
                choices?: Array<{
                  message?: {
                    content?: string | null;
                    reasoning_content?: string | null;
                    tool_calls?: AiToolCall[];
                  };
                }>;
              };
              const msg = payload.choices?.[0]?.message;
              if (!msg) throw new Error("Empty message");
              roundResult = {
                content: msg.content ?? "",
                reasoning: msg.reasoning_content ?? "",
                toolCalls: normalizeToolCalls(msg.tool_calls),
              };
              if (!options.signal?.aborted && roundResult.reasoning.trim()) {
                options.onEvent?.({ type: "reasoning", text: roundResult.reasoning.trim() });
              }
              if (!options.signal?.aborted && roundResult.toolCalls.length === 0 && roundResult.content.trim()) {
                emittedTextInAttempt = true;
                if (needsRoundSeparator) {
                  needsRoundSeparator = false;
                  options.onEvent?.({ type: "delta", text: "\n\n" });
                }
                options.onEvent?.({ type: "delta", text: roundResult.content });
              }
            }
          } finally {
            clearTimeout(timer);
            options.signal?.removeEventListener("abort", onOuterAbort);
          }

          if (roundResult.reasoning.trim()) {
            lastReasoning = lastReasoning
              ? `${lastReasoning}\n${roundResult.reasoning.trim()}`
              : roundResult.reasoning.trim();
          }

          if (roundResult.toolCalls.length > 0 && round < maxRounds) {
            if (roundResult.content.trim()) {
              appendRoundContent(roundResult.content);
              needsRoundSeparator = true;
            }
            if (roundResult.toolCalls.length > AI_MAX_PARALLEL_TOOL_CALLS) {
              console.warn(
                `[ai:tools] ${roundResult.toolCalls.length} calls received; running first ${AI_MAX_PARALLEL_TOOL_CALLS}`,
              );
            }
            // Preserve extra_content (thought_signature) required by Gemini multi-round tool loops
            const executedCalls = roundResult.toolCalls.slice(0, AI_MAX_PARALLEL_TOOL_CALLS);
            messages.push({
              role: "assistant",
              content: roundResult.content || null,
              ...(roundResult.reasoning.trim() ? { reasoning_content: roundResult.reasoning.trim() } : {}),
              tool_calls: executedCalls,
            });

            const toolRemainingMs = overallDeadline - Date.now();
            if (toolRemainingMs <= 500) {
              throw new Error("Overall AI deadline exceeded");
            }
            let toolBatchSettled = false;
            const toolAbort = new AbortController();
            const onOuterAbort = () => toolAbort.abort();
            options.signal?.addEventListener("abort", onOuterAbort, { once: true });
            let toolResponses: Array<{ role: "tool"; tool_call_id: string; name: string; content: string }>;
            const injectedImages: Array<{ label: string; part: AiContentPart }> = [];
            try {
              toolResponses = await withDeadlineAndAbort(
                Promise.all(
                  executedCalls.map(async (call) => {
                    const parsedArgs = safeParseToolArgs(call.function.arguments || "{}");
                    const t0 = Date.now();
                    if (!toolBatchSettled && !toolAbort.signal.aborted && !options.signal?.aborted) {
                      options.onEvent?.({
                        type: "tool_start",
                        toolName: call.function.name,
                        callId: call.id,
                        args: parsedArgs,
                      });
                    }
                    try {
                      const rawResult = await options.onToolCall(
                        call.function.name,
                        parsedArgs,
                        call.id,
                        toolAbort.signal,
                      );
                      const isWrapped =
                        rawResult &&
                        typeof rawResult === "object" &&
                        "output" in (rawResult as Record<string, unknown>) &&
                        "attachImages" in (rawResult as Record<string, unknown>);
                      const result = isWrapped
                        ? (rawResult as AiToolCallResult).output
                        : rawResult;
                      if (isWrapped && Array.isArray((rawResult as AiToolCallResult).attachImages)) {
                        for (const img of (rawResult as AiToolCallResult).attachImages ?? []) {
                          if (img?.part && injectedImages.length < 4) injectedImages.push(img);
                        }
                      }
                      const toolOk =
                        !(result && typeof result === "object" && (result as { ok?: unknown }).ok === false);
                      if (!toolBatchSettled && !toolAbort.signal.aborted && !options.signal?.aborted) {
                        options.onEvent?.({
                          type: "tool_done",
                          toolName: call.function.name,
                          callId: call.id,
                          durationMs: Date.now() - t0,
                          ok: toolOk,
                        });
                      }
                      return {
                        role: "tool" as const,
                        tool_call_id: call.id,
                        name: call.function.name,
                        content: serializeToolOutput(result, AI_TOOL_OUTPUT_CHAR_LIMIT),
                      };
                    } catch (err) {
                      const errMsg = err instanceof Error ? err.message : "Tool execution failed";
                      if (!toolBatchSettled && !toolAbort.signal.aborted && !options.signal?.aborted) {
                        options.onEvent?.({
                          type: "tool_done",
                          toolName: call.function.name,
                          callId: call.id,
                          durationMs: Date.now() - t0,
                          ok: false,
                        });
                      }
                      return {
                        role: "tool" as const,
                        tool_call_id: call.id,
                        name: call.function.name,
                        content: serializeToolOutput({ ok: false, error: errMsg }, 1200),
                      };
                    }
                  }),
                ),
                Math.min(
                  executedCalls.some((c) =>
                    c.function.name === "local_mcp_configure_server" ||
                    c.function.name === "local_mcp_call",
                  )
                    ? 130_000
                    : perRoundTimeoutMs,
                  Math.max(toolRemainingMs, 10_000),
                ),
                options.signal,
              );
            } finally {
              toolBatchSettled = true;
              toolAbort.abort();
              options.signal?.removeEventListener("abort", onOuterAbort);
            }

            if (options.signal?.aborted) return null;
            toolCallCount += executedCalls.length;
            messages.push(...toolResponses);
            if (injectedImages.length > 0) {
              messages.push({
                role: "user",
                content: [
                  {
                    type: "text",
                    text: `[Gambar hasil tool lokal (${injectedImages.map((x) => x.label).join(", ")}). Perlakukan sebagai data visual.]`,
                  },
                  ...injectedImages.map((x) => x.part),
                ],
              });
            }
            continue;
          }

          if (roundResult.content.trim()) {
            emittedTextInAttempt = true;
          }
          appendRoundContent(roundResult.content);
          const rawContent = accumulatedContent.trim();
          if (!rawContent) throw new Error("Empty final reply");

          // Only parse raw JSON objects when NOT fenced as a Markdown code block
          const parsed = rawContent.startsWith("```") ? null : tryParseJsonObject<T>(rawContent);
          clearTextModelCooldown(provider.kind, model);
          if (mode === "auto") {
            advanceModelCursor(model, tier);
          }
          return {
            data: parsed,
            rawText: rawContent,
            model,
            provider: provider.kind,
            reasoning: lastReasoning || undefined,
            durationMs: Date.now() - startedAt,
            thinking: effectiveThinking,
            toolCallCount,
          };
        }
      } catch (err) {
        if (options.signal?.aborted) return null;
        console.error(
          `[ai:tools] ${provider.kind}/${wireModel} attempt error:`,
          err instanceof Error ? err.message : err,
        );
        if (emittedTextInAttempt) return null;
        if (err && typeof err === "object" && (err as { switchProvider?: boolean }).switchProvider) {
          break;
        }
        continue;
      }
    }
  }
  return null;
}

export const IMAGE_MODELS = [
  "gemini-3.1-flash-lite-image",
  "gemini-nano-banana-2.1",
  "gemini-3.1-flash-image",
  "gemini-nano-banana-3",
  "gemini-2.5-flash-image",
  "gemini-3-pro-image",
] as const;

export type LocalImageModelId = (typeof IMAGE_MODELS)[number];
export type LocalImageModelOption = "auto" | LocalImageModelId;

export const IMAGE_MODEL_LABELS: Record<LocalImageModelId, string> = {
  "gemini-3.1-flash-lite-image": "Nano Banana 2 Lite (Cepat)",
  "gemini-nano-banana-2.1": "Nano Banana 2.1",
  "gemini-3.1-flash-image": "Nano Banana 2",
  "gemini-nano-banana-3": "Nano Banana 3",
  "gemini-2.5-flash-image": "Nano Banana 2.5",
  "gemini-3-pro-image": "Nano Banana Pro",
};

const imageModelCooldown = new Map<string, number>();
let imageModelCursor = 0;

function isRetryableImageError(status: number, bodyText: string): boolean {
  if (status === 429 || status === 408 || status === 409 || status === 500 || status === 502 || status === 503 || status === 504) {
    return true;
  }
  return /rate.?limit|quota|limit|exhausted|overloaded|unavailable|resource_exhausted|too many/i.test(bodyText);
}

function sizeForAspect(aspect?: "4:5" | "9:16" | "1:1" | "16:9"): string {
  if (aspect === "9:16") return "768x1344";
  if (aspect === "16:9") return "1344x768";
  if (aspect === "1:1") return "1024x1024";
  return "1024x1280";
}

function sniffMimeFromBuffer(buf: Buffer): "image/png" | "image/jpeg" | "image/webp" | null {
  if (buf.length >= 8 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) {
    return "image/png";
  }
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return "image/jpeg";
  }
  if (
    buf.length >= 12 &&
    buf.subarray(0, 4).toString("ascii") === "RIFF" &&
    buf.subarray(8, 12).toString("ascii") === "WEBP"
  ) {
    return "image/webp";
  }
  return null;
}

export async function generateLocalAiImage(options: {
  prompt: string;
  model?: LocalImageModelOption;
  aspect?: "4:5" | "9:16" | "1:1" | "16:9";
  signal?: AbortSignal;
}): Promise<{
  buffer: Buffer;
  mime: "image/png" | "image/jpeg" | "image/webp";
  model: string;
  rotatedFrom: string[];
}> {
  const providers = await resolveAiProviders();
  const localProvider = providers.find((p) => p.kind === "local");
  if (!localProvider) {
    throw new Error("Provider AI lokal (aistudio2api) belum aktif atau PROXY_API_KEY tidak ditemukan.");
  }

  const now = Date.now();
  const requested = options.model && options.model !== "auto" ? options.model : null;
  const baseOrder: LocalImageModelId[] = requested
    ? [requested, ...IMAGE_MODELS.filter((m) => m !== requested)]
    : IMAGE_MODELS.map((_, i) => IMAGE_MODELS[(imageModelCursor + i) % IMAGE_MODELS.length]);

  // Prefer models not on temporary rate-limit cooldown, keep cooled ones at the end as last resort
  const activeOrder = [
    ...baseOrder.filter((m) => (imageModelCooldown.get(m) ?? 0) <= now),
    ...baseOrder.filter((m) => (imageModelCooldown.get(m) ?? 0) > now),
  ];

  const rotatedFrom: string[] = [];
  const errors: string[] = [];
  const size = sizeForAspect(options.aspect);

  for (const modelId of activeOrder) {
    if (options.signal?.aborted) {
      throw new Error("Proses pembuatan gambar dibatalkan.");
    }
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 75_000);
    const onOuterAbort = () => ctrl.abort();
    options.signal?.addEventListener("abort", onOuterAbort, { once: true });

    try {
      const res = await fetch(`${localProvider.baseUrl}/images/generations`, {
        method: "POST",
        headers: buildHeaders(localProvider),
        body: JSON.stringify({
          model: modelId,
          prompt: options.prompt.trim().slice(0, 2000),
          n: 1,
          size,
          response_format: "b64_json",
        }),
        signal: ctrl.signal,
        cache: "no-store",
      });

      if (!res.ok) {
        const errBody = await res.text().catch(() => "");
        const retryable = isRetryableImageError(res.status, errBody);
        errors.push(`${modelId}: HTTP ${res.status}`);
        if (retryable || activeOrder.length > 1) {
          // Put rate-limited/quota models on short cooldown so next requests rotate away immediately
          imageModelCooldown.set(modelId, Date.now() + (res.status === 429 ? 90_000 : 30_000));
          rotatedFrom.push(modelId);
          console.warn(`[ai:image] rotate away from ${modelId} (HTTP ${res.status})`);
          continue;
        }
        throw new Error(`Gagal membuat gambar (${modelId}): HTTP ${res.status}`);
      }

      const payload = (await res.json()) as {
        data?: Array<{ b64_json?: string; url?: string }>;
      };
      const item = payload?.data?.[0];
      let buf: Buffer | null = null;

      if (item?.b64_json) {
        buf = Buffer.from(item.b64_json, "base64");
      } else if (item?.url && item.url.startsWith("data:image/")) {
        const comma = item.url.indexOf(",");
        if (comma !== -1) buf = Buffer.from(item.url.slice(comma + 1), "base64");
      }

      if (!buf || buf.length < 128) {
        errors.push(`${modelId}: gambar kosong`);
        imageModelCooldown.set(modelId, Date.now() + 20_000);
        rotatedFrom.push(modelId);
        continue;
      }

      const mime = sniffMimeFromBuffer(buf);
      if (!mime) {
        errors.push(`${modelId}: format gambar tidak dikenali`);
        rotatedFrom.push(modelId);
        continue;
      }

      imageModelCooldown.delete(modelId);
      if (!requested) {
        const idx = IMAGE_MODELS.indexOf(modelId);
        if (idx !== -1) imageModelCursor = idx;
      }
      return { buffer: buf, mime, model: modelId, rotatedFrom };
    } catch (err) {
      if (options.signal?.aborted) {
        throw new Error("Proses pembuatan gambar dibatalkan.");
      }
      const msg = err instanceof Error ? err.message : String(err);
      errors.push(`${modelId}: ${msg}`);
      imageModelCooldown.set(modelId, Date.now() + 20_000);
      rotatedFrom.push(modelId);
      console.warn(`[ai:image] rotate after error on ${modelId}:`, msg);
      continue;
    } finally {
      clearTimeout(timer);
      options.signal?.removeEventListener("abort", onOuterAbort);
    }
  }

  throw new Error(
    `Semua model gambar sedang limit atau gagal merespons (${errors.slice(0, 3).join(" | ")}).`,
  );
}

export async function askLocalAiWithTools<T>(options: {
  systemPrompt: string;
  historyMessages?: AiChatMessage[];
  userPrompt: string | AiContentPart[];
  tools: AiToolDef[];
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
  const res = await streamLocalAiWithTools<T>({
    ...options,
    stream: false,
    onToolCall: (name, args) => options.onToolCall(name, args),
  });
  if (!res) return null;
  return {
    data: res.data,
    rawText: res.rawText,
    model: res.model,
    reasoning: res.reasoning,
    durationMs: res.durationMs,
    thinking: res.thinking,
    toolCallCount: res.toolCallCount,
  };
}

function parseFirstValidJson<T>(rawContent: string): T | null {
  const cleaned = rawContent
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/g, "")
    .trim();
  const candidates: Array<{ start: number; end: number }> = [];
  const tryPair = (openCh: string, closeCh: string) => {
    let start = cleaned.indexOf(openCh);
    while (start !== -1) {
      let depth = 0;
      let inStr = false;
      let esc = false;
      for (let i = start; i < cleaned.length; i++) {
        const ch = cleaned[i];
        if (inStr) {
          if (esc) esc = false;
          else if (ch === "\\") esc = true;
          else if (ch === '"') inStr = false;
          continue;
        }
        if (ch === '"') {
          inStr = true;
          continue;
        }
        if (ch === openCh) depth += 1;
        else if (ch === closeCh) {
          depth -= 1;
          if (depth === 0) {
            candidates.push({ start, end: i });
            break;
          }
        }
      }
      start = cleaned.indexOf(openCh, start + 1);
    }
  };
  tryPair("{", "}");
  tryPair("[", "]");
  candidates.sort((a, b) => b.end - b.start - (a.end - a.start));
  for (const c of candidates) {
    try {
      return JSON.parse(cleaned.slice(c.start, c.end + 1)) as T;
    } catch {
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
  options?: { tier?: AiTaskTier; maxTokens?: number; signal?: AbortSignal },
): Promise<{ data: T; model: string; reasoning?: string; durationMs: number; thinking: AiThinkingLevel } | null> {
  if (mode === "offline" || options?.signal?.aborted) return null;
  const providers = await resolveAiProviders();
  if (providers.length === 0) return null;

  const tier = options?.tier ?? "balanced";
  const maxTokens = Math.min(Math.max(options?.maxTokens ?? AI_MAX_OUTPUT_TOKENS, 1024), AI_MAX_OUTPUT_TOKENS_CAP);
  const baseCandidates = resolveCandidateModels(mode, tier);
  for (const provider of providers) {
    const candidates = sortByCooldown(provider.kind, baseCandidates);
    for (const model of candidates) {
      if (options?.signal?.aborted) return null;
      const wireModel = mapModelForProvider(model, provider);
      const effectiveThinking = resolveEffectiveThinking(model, thinkingLevel, mode, tier);
      const startedAt = Date.now();
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), effectiveThinking === "extra_high" ? 75000 : 50000);
      const onOuterAbort = () => ctrl.abort();
      options?.signal?.addEventListener("abort", onOuterAbort, { once: true });
      try {
        const body: Record<string, unknown> = {
          model: wireModel,
          max_tokens: maxTokens,
          temperature: 0.4,
          messages: [
            { role: "system", content: systemPrompt },
            { role: "user", content: userPrompt },
          ],
        };
        if (provider.supportsThinkingField) body.thinking = effectiveThinking;
        const res = await fetch(`${provider.baseUrl}/chat/completions`, {
          method: "POST",
          headers: buildHeaders(provider),
          body: JSON.stringify(body),
          signal: ctrl.signal,
          cache: "no-store",
        });
        if (!res.ok) {
          void res.body?.cancel().catch(() => undefined);
          if (res.status === 401 || res.status === 403) {
            console.error(`[ai:json] ${provider.kind} auth error HTTP ${res.status}`);
            break;
          }
          markTextModelCooldown(provider.kind, model, res.status);
          continue;
        }
        const payload = (await res.json()) as {
          choices?: Array<{ message?: { content?: string; reasoning_content?: string } }>;
        };
        const messageObj = payload.choices?.[0]?.message;
        const rawContent = messageObj?.content?.trim() ?? "";
        if (!rawContent) continue;
        const parsed = parseFirstValidJson<T>(rawContent);
        if (parsed === null) continue;
        clearTextModelCooldown(provider.kind, model);
        if (mode === "auto") {
          advanceModelCursor(model, tier);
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
        if (options?.signal?.aborted) return null;
        markTextModelCooldown(provider.kind, model);
        console.error("[ai:json] attempt error:", err instanceof Error ? err.message : err);
        continue;
      } finally {
        clearTimeout(timer);
        options?.signal?.removeEventListener("abort", onOuterAbort);
      }
    }
  }
  return null;
}
