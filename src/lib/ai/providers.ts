import "server-only";
import { promises as fs } from "node:fs";
import {
  DEFAULT_LOCAL_ENV_PATH,
  GEMINI_OPENAI_URL,
  LOCAL_DEFAULT_URL,
  MODELS,
  MODEL_CONTEXT_LIMITS,
  MODEL_THINKING_LEVELS,
  OPENROUTER_URL,
  TIER_MODELS,
  sortByCooldown,
  tierCursor,
  type AiProviderConfig,
  type AiProviderKind,
  type AiTaskTier,
  type AiThinkingLevel,
  type LocalAiModelId,
  type LocalAiModelOption,
} from "./config";

let localKeyCache: { envPath: string; value: string; expiresAt: number } | null = null;

export function isLoopbackHost(hostname: string): boolean {
  return hostname === "127.0.0.1" || hostname === "localhost" || hostname === "[::1]";
}

export function normalizeRemoteHttpsUrl(raw: string | undefined, fallback: string): string | null {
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

export function normalizeLocalBaseUrl(raw?: string): string | null {
  const safe = normalizeRemoteHttpsUrl(raw, LOCAL_DEFAULT_URL);
  if (!safe) return null;
  return /\/(?:v\d+(?:alpha|beta)?|openai)$/i.test(safe) ? safe : `${safe}/v1`;
}

export async function readLocalProxyKey(): Promise<string> {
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

export function mapModelForProvider(model: LocalAiModelId, provider: AiProviderConfig): string {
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

export function buildHeaders(provider: AiProviderConfig): Record<string, string> {
  return {
    Authorization: `Bearer ${provider.apiKey}`,
    "Content-Type": "application/json",
    ...(provider.extraHeaders ?? {}),
  };
}

export function resolveCandidateModels(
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

export function advanceModelCursor(winningModel: LocalAiModelId, tier: AiTaskTier = "heavy"): void {
  const cfg = TIER_MODELS[tier];
  const idx = cfg.primary.indexOf(winningModel);
  if (idx >= 0) {
    tierCursor[tier] = (idx + 1) % cfg.primary.length;
  }
}

export function resolveEffectiveThinking(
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

export function resolveThinkingForModel(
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
