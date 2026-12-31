import "server-only";
import {
  AI_MAX_OUTPUT_TOKENS,
  AI_MAX_OUTPUT_TOKENS_CAP,
  clearTextModelCooldown,
  markTextModelCooldown,
  sortByCooldown,
  type AiChatMessage,
  type AiContentPart,
  type AiProviderKind,
  type AiTaskTier,
  type AiThinkingLevel,
  type LocalAiModelId,
  type LocalAiModelOption,
} from "./config";
import {
  advanceModelCursor,
  buildHeaders,
  mapModelForProvider,
  resolveAiProviders,
  resolveCandidateModels,
  resolveEffectiveThinking,
  resolveThinkingForModel,
} from "./providers";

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

