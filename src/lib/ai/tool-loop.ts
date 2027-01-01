import "server-only";
import {
  AI_DEFAULT_MAX_ROUNDS,
  AI_MAX_OUTPUT_TOKENS,
  AI_MAX_OUTPUT_TOKENS_CAP,
  AI_MAX_PARALLEL_TOOL_CALLS,
  AI_MAX_ROUNDS_CAP,
  AI_OVERALL_REQUEST_DEADLINE_MS,
  AI_TOOL_OUTPUT_CHAR_LIMIT,
  clearTextModelCooldown,
  isContextOverflowError,
  markTextModelCooldown,
  sortByCooldown,
  trimHistoryForRetry,
  type AiChatMessage,
  type AiContentPart,
  type AiProviderKind,
  type AiStreamEvent,
  type AiTaskTier,
  type AiThinkingLevel,
  type AiToolCall,
  type AiToolDef,
  type LocalAiModelOption,
} from "./config";
import {
  advanceModelCursor,
  buildHeaders,
  mapModelForProvider,
  resolveAiProviders,
  resolveCandidateModels,
  resolveEffectiveThinking,
} from "./providers";
import {
  buildConversationMessages,
  consumeChatCompletionSse,
  normalizeToolCalls,
  safeParseToolArgs,
  serializeToolOutput,
  tryParseJsonObject,
  withDeadlineAndAbort,
  type AiToolCallResult,
  type CompletionRoundResult,
} from "./stream-helpers";

const MUTATING_TOOLS = new Set([
  "create_project",
  "curate_moodboard",
  "update_project_brief_storyboard",
  "generate_storyboard_frame",
  "generate_storyboard_frames_batch",
  "save_reference",
  "sync_meta_feed",
]);

const LONG_RUNNING_TOOLS = new Set([
  "local_mcp_configure_server",
  "local_mcp_call",
  "curate_moodboard",
  "generate_storyboard_frames_batch",
]);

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
      let executedMutatingTool = false;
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
            let shouldStopLoop = false;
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
                        ("attachImages" in (rawResult as Record<string, unknown>) ||
                          "stopLoop" in (rawResult as Record<string, unknown>)) &&
                        "output" in (rawResult as Record<string, unknown>);
                      const result = isWrapped
                        ? (rawResult as AiToolCallResult).output
                        : rawResult;
                      if (isWrapped && (rawResult as AiToolCallResult).stopLoop) {
                        shouldStopLoop = true;
                      }
                      if (isWrapped && Array.isArray((rawResult as AiToolCallResult).attachImages)) {
                        for (const img of (rawResult as AiToolCallResult).attachImages ?? []) {
                          if (img?.part && injectedImages.length < 4) injectedImages.push(img);
                        }
                      }
                      const toolOk =
                        !(result && typeof result === "object" && (result as { ok?: unknown }).ok === false);
                      if (toolOk && MUTATING_TOOLS.has(call.function.name)) {
                        executedMutatingTool = true;
                      }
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
                  executedCalls.some((c) => LONG_RUNNING_TOOLS.has(c.function.name))
                    ? 150_000
                    : perRoundTimeoutMs,
                  Math.max(toolRemainingMs, 1_500),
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
            if (shouldStopLoop) {
              clearTextModelCooldown(provider.kind, model);
              if (mode === "auto") advanceModelCursor(model, tier);
              return {
                data: null,
                rawText: accumulatedContent.trim(),
                model,
                provider: provider.kind,
                reasoning: lastReasoning || undefined,
                durationMs: Date.now() - startedAt,
                thinking: effectiveThinking,
                toolCallCount,
              };
            }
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
        // Never replay non-idempotent mutating tools on a fallback model
        if (emittedTextInAttempt || executedMutatingTool) return null;
        if (err && typeof err === "object" && (err as { switchProvider?: boolean }).switchProvider) {
          break;
        }
        continue;
      }
    }
  }
  return null;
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
