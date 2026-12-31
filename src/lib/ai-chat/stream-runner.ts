import "server-only";
import { NextResponse } from "next/server";
import {
  AI_DEFAULT_MAX_ROUNDS,
  AI_MAX_OUTPUT_TOKENS,
  streamLocalAiWithTools,
  type AiChatMessage,
  type AiContentPart,
  type AiThinkingLevel,
  type LocalAiModelOption,
} from "@/lib/ai";
import type { AiToolDefinition } from "@/lib/ai-tools";
import type { ChatReferencedPost, ChatTraceNode } from "@/types/studio";
import { mergeAndFilterActions } from "./actions";
import {
  ALLOWED_TOOL_IDS,
  buildContextSuggestions,
  type ActionItem,
  type AiChatOutput,
} from "./schema";

export function createOfflineSseResponse(
  req: Request,
  trace: ChatTraceNode[],
  referencedPosts: ChatReferencedPost[],
  offlineReply: string,
  payload: unknown,
): Response {
  const encoder = new TextEncoder();
  let closed = false;
  const streamBody = new ReadableStream<Uint8Array>({
    start(controller) {
      const emit = (ev: string, data: unknown) => {
        if (closed || req.signal.aborted) return;
        try {
          controller.enqueue(encoder.encode(`event: ${ev}\ndata: ${JSON.stringify(data)}\n\n`));
        } catch {
          closed = true;
        }
      };
      const closeSafe = () => {
        if (closed) return;
        closed = true;
        try {
          controller.close();
        } catch {
          // already closed
        }
      };
      emit("trace", { trace, referencedPosts });
      emit("delta", { text: offlineReply });
      emit("done", payload);
      closeSafe();
    },
    cancel() {
      closed = true;
    },
  });
  return new Response(streamBody, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
    },
  });
}

export interface RunLiveChatStreamInput {
  req: Request;
  wantStream: boolean;
  sessionId?: string;
  userMsgId?: string;
  message: string;
  tool: (typeof ALLOWED_TOOL_IDS)[number] | null;
  hasImages: boolean;
  canSyncMeta: boolean;
  systemPrompt: string;
  keptPrior: AiChatMessage[];
  userPrompt: string | AiContentPart[];
  availableTools: AiToolDefinition[];
  effectiveMode: LocalAiModelOption;
  effectiveThinking: AiThinkingLevel;
  trace: ChatTraceNode[];
  referencedPostsForSave: ChatReferencedPost[];
  executeChatTool: (
    name: string,
    args: Record<string, unknown>,
    state: {
      toolActions: ActionItem[];
      fetchedNewFeedRef: { value: boolean };
      pendingQuestionsRef: { value: import("@/types/studio").ChatQuestionItem[] };
      questionIntroRef: { value: string };
    },
    signal?: AbortSignal,
    onWaitingApproval?: (label: string) => void,
  ) => Promise<{
    result: unknown;
    attachImages?: Array<{ label: string; part: AiContentPart }>;
    pendingQuestions?: import("@/types/studio").ChatQuestionItem[];
  }>;
  finalizeAndSave: (params: {
    reply: string;
    model: string;
    actions: ActionItem[];
    suggestions: Array<{ text: string; tool?: (typeof ALLOWED_TOOL_IDS)[number] }>;
    questions?: import("@/types/studio").ChatQuestionItem[];
  }) => unknown;
}

export async function runLiveChatResponse(input: RunLiveChatStreamInput): Promise<Response> {
  const {
    req,
    wantStream,
    sessionId,
    userMsgId,
    message,
    tool,
    hasImages,
    canSyncMeta,
    systemPrompt,
    keptPrior,
    userPrompt,
    availableTools,
    effectiveMode,
    effectiveThinking,
    trace,
    referencedPostsForSave,
    executeChatTool,
    finalizeAndSave,
  } = input;

  if (wantStream) {
      const encoder = new TextEncoder();
      let closed = false;
      const streamCancelCtrl = new AbortController();
      const onReqAbort = () => streamCancelCtrl.abort();
      if (req.signal.aborted) {
        streamCancelCtrl.abort();
      } else {
        req.signal.addEventListener("abort", onReqAbort, { once: true });
      }
      const cancelStream = () => {
        closed = true;
        req.signal.removeEventListener("abort", onReqAbort);
        streamCancelCtrl.abort();
      };
        const streamBody = new ReadableStream<Uint8Array>({
          cancel() {
            cancelStream();
          },
          async start(controller) {
            const emit = (ev: string, data: unknown) => {
              if (closed || streamCancelCtrl.signal.aborted) return;
              try {
                if (controller.desiredSize === null) {
                  closed = true;
                  return;
                }
                controller.enqueue(encoder.encode(`event: ${ev}\ndata: ${JSON.stringify(data)}\n\n`));
              } catch {
                closed = true;
              }
            };
            const closeSafe = () => {
              if (closed) return;
              closed = true;
              try {
                if (controller.desiredSize !== null) controller.close();
              } catch {
                // already closed
              }
            };

          emit("trace", { trace, referencedPosts: referencedPostsForSave });

          const toolActions: ActionItem[] = [];
          const fetchedNewFeedRef = { value: false };
          const pendingQuestionsRef = { value: [] as import("@/types/studio").ChatQuestionItem[] };
          const questionIntroRef = { value: "" };
          const runningLabels = new Map<string, string>();
          let liveReasoningRaw = "";
          let streamedChars = 0;

          try {
            const aiRes = await streamLocalAiWithTools<AiChatOutput>({
              systemPrompt,
              historyMessages: keptPrior,
              userPrompt,
              tools: availableTools,
              mode: effectiveMode,
              tier: "heavy",
              thinkingLevel: effectiveThinking,
              maxRounds: AI_DEFAULT_MAX_ROUNDS,
              maxTokens: AI_MAX_OUTPUT_TOKENS,
              stream: true,
              signal: streamCancelCtrl.signal,
      onEvent: (ev) => {
        if (closed || streamCancelCtrl.signal.aborted) return;
        if (ev.type === "delta" && ev.text) {
          if (streamedChars === 0) {
            const runningThought = trace.find((t) => t.id === "reasoning" && t.status === "running");
            if (runningThought) {
              runningThought.status = "done";
              emit("trace", { trace, referencedPosts: referencedPostsForSave });
            }
          }
          streamedChars += ev.text.length;
          emit("delta", { text: ev.text });
        } else if (ev.type === "reasoning" && ev.text) {
          // Accumulate raw reasoning chunks so sentences stay intact in live AiThinkingTrace
          liveReasoningRaw += (liveReasoningRaw && !liveReasoningRaw.endsWith("\n") ? "\n" : "") + ev.text;
          const lines = liveReasoningRaw
            .split(/\n+|(?<=[.!?])\s+/)
            .map((s) => s.trim())
            .filter(Boolean)
            .slice(-36);
          const existing = trace.find((t) => t.id === "reasoning");
          if (existing) {
            existing.lines = lines;
            existing.status = "running";
          } else {
            trace.push({
              id: "reasoning",
              type: "reasoning",
              label: "Proses berpikir",
              detail: String(effectiveMode),
              lines,
              status: "running",
            });
          }
          emit("trace", { trace, referencedPosts: referencedPostsForSave });
        } else if (ev.type === "tool_start") {
          const lbl = ev.toolName || "tool";
          if (ev.callId) runningLabels.set(ev.callId, lbl);
          emit("tool_progress", {
            phase: "start",
            toolName: lbl,
            callId: ev.callId,
          });
        } else if (ev.type === "tool_done") {
          const lbl = (ev.callId && runningLabels.get(ev.callId)) || ev.toolName || "tool";
          emit("tool_progress", {
            phase: "done",
            toolName: lbl,
            callId: ev.callId,
            ok: ev.ok,
            durationMs: ev.durationMs,
          });
          emit("trace", { trace, referencedPosts: referencedPostsForSave });
        } else if (ev.type === "model_switch") {
          emit("tool_progress", { phase: "model_switch", model: ev.model });
        }
      },
              onToolCall: async (name, args, callId, signal) => {
                const exec = await executeChatTool(
                  name,
                  args,
                  {
                    toolActions,
                    fetchedNewFeedRef,
                    pendingQuestionsRef,
                    questionIntroRef,
                  },
                  signal,
                  (waitLabel) => {
                    emit("tool_progress", {
                      phase: "start",
                      toolName: waitLabel,
                      callId,
                    });
                  },
                );
                const hasQuestions =
                  Array.isArray(exec.pendingQuestions) && exec.pendingQuestions.length > 0;
                if (hasQuestions) {
                  emit("question_prompt", { questions: exec.pendingQuestions, intro: questionIntroRef.value });
                }
                if ((exec.attachImages && exec.attachImages.length > 0) || hasQuestions) {
                  return {
                    output: exec.result,
                    attachImages: exec.attachImages,
                    stopLoop: hasQuestions,
                  };
                }
                return exec.result;
              },
            });

            if (streamCancelCtrl.signal.aborted || closed) {
              closeSafe();
              return;
            }

            const hasPendingQuestions = pendingQuestionsRef.value.length > 0;
            if (!aiRes || (!aiRes.rawText && !aiRes.data?.reply && !hasPendingQuestions)) {
              // Honest error — DO NOT save fake offline reply into SQLite
              emit("error", {
                ok: false,
                sessionId,
                userMessageId: userMsgId,
                error:
                  streamedChars > 0
                    ? "Koneksi ke model AI terputus di tengah jawaban. Silakan klik Coba Lagi."
                    : "Model AI sedang tidak terjangkau atau gagal merespons. Pastikan provider AI aktif lalu klik Coba Lagi (atau pilih mode Offline).",
              });
              closeSafe();
              return;
            }

            const finalReply = (
              String(aiRes.data?.reply || aiRes.rawText).trim() ||
              (hasPendingQuestions
                ? questionIntroRef.value || "Sebelum lanjut menyusun konsep, bantu kunci beberapa detail dulu:"
                : "")
            ).trim();
            if (streamedChars === 0 && finalReply) {
              emit("delta", { text: finalReply });
            }
            const thoughtText = (aiRes.reasoning || aiRes.data?.thought || "").trim();
            if (thoughtText) {
              const thoughtLines = thoughtText
                .split(/\n+|(?<=[.!?])\s+/)
                .map((s) => s.trim())
                .filter(Boolean)
                .slice(-36);
              const existingThought = trace.find((t) => t.id === "reasoning");
              if (existingThought) {
                existingThought.detail = aiRes.model;
                const mergedLines = [...(existingThought.lines ?? [])];
                for (const ln of thoughtLines) {
                  if (!mergedLines.includes(ln)) mergedLines.push(ln);
                }
                existingThought.lines = mergedLines.slice(-36);
                existingThought.status = "done";
                existingThought.durationMs = aiRes.durationMs;
              } else {
                trace.push({
                  id: "reasoning",
                  type: "reasoning",
                  label: "Proses berpikir",
                  detail: aiRes.model,
                  lines: thoughtLines,
                  status: "done",
                  durationMs: aiRes.durationMs,
                });
              }
            }
            const lingeringReasoning = trace.find((t) => t.id === "reasoning" && t.status === "running");
            if (lingeringReasoning) {
              lingeringReasoning.status = "done";
              lingeringReasoning.durationMs = aiRes.durationMs;
            }

            const rawActions = Array.isArray(aiRes.data?.actions) ? aiRes.data.actions : [];
            const actions = mergeAndFilterActions(rawActions, toolActions, fetchedNewFeedRef.value, canSyncMeta);
            const suggestions =
              Array.isArray(aiRes.data?.suggestions) && aiRes.data.suggestions.length > 0
                ? aiRes.data.suggestions
                    .filter((s) => s && typeof s.text === "string" && s.text.trim().length >= 3)
                    .slice(0, 3)
                    .map((s) => ({
                      text: s.text.trim().slice(0, 48),
                      tool:
                        s.tool && (ALLOWED_TOOL_IDS as readonly string[]).includes(s.tool)
                          ? s.tool
                          : undefined,
                    }))
                : buildContextSuggestions(message, tool, hasImages);

            const payload = finalizeAndSave({
              reply: finalReply,
              model: aiRes.model,
              actions,
              suggestions: hasPendingQuestions ? [] : suggestions,
              questions: hasPendingQuestions ? pendingQuestionsRef.value : undefined,
            });
            emit("done", payload);
            closeSafe();
          } catch (err) {
            if (!streamCancelCtrl.signal.aborted && !closed) {
              emit("error", {
                ok: false,
                sessionId,
                userMessageId: userMsgId,
                error: err instanceof Error ? err.message : "Gagal terhubung ke model AI.",
              });
            }
            closeSafe();
          } finally {
            req.signal.removeEventListener("abort", onReqAbort);
          }
        },
      });

      return new Response(streamBody, {
        headers: {
          "Content-Type": "text/event-stream; charset=utf-8",
          "Cache-Control": "no-cache, no-transform",
          Connection: "keep-alive",
        },
      });
  }

    const toolActions: ActionItem[] = [];
    const fetchedNewFeedRef = { value: false };
    const pendingQuestionsRef = { value: [] as import("@/types/studio").ChatQuestionItem[] };
    const questionIntroRef = { value: "" };
    const aiRes = await streamLocalAiWithTools<AiChatOutput>({
      systemPrompt,
      historyMessages: keptPrior,
      userPrompt,
      tools: availableTools,
      mode: effectiveMode,
      tier: "heavy",
      thinkingLevel: effectiveThinking,
      maxRounds: AI_DEFAULT_MAX_ROUNDS,
      maxTokens: AI_MAX_OUTPUT_TOKENS,
      stream: false,
      signal: req.signal,
      onToolCall: async (name, args, _callId, signal) => {
        const exec = await executeChatTool(
          name,
          args,
          {
            toolActions,
            fetchedNewFeedRef,
            pendingQuestionsRef,
            questionIntroRef,
          },
          signal,
        );
        const hasQuestions =
          Array.isArray(exec.pendingQuestions) && exec.pendingQuestions.length > 0;
        if ((exec.attachImages && exec.attachImages.length > 0) || hasQuestions) {
          return {
            output: exec.result,
            attachImages: exec.attachImages,
            stopLoop: hasQuestions,
          };
        }
        return exec.result;
      },
    });

    const hasPendingQuestions = pendingQuestionsRef.value.length > 0;
    if (!aiRes || (!aiRes.rawText && !aiRes.data?.reply && !hasPendingQuestions)) {
      return NextResponse.json(
        {
          ok: false,
          sessionId,
          userMessageId: userMsgId,
          error:
            "Model AI sedang tidak terjangkau atau gagal merespons. Pastikan provider AI aktif lalu coba lagi (atau pilih mode Offline).",
          trace,
        },
        { status: 503 },
      );
    }

    const finalReply = (
      String(aiRes.data?.reply || aiRes.rawText).trim() ||
      (hasPendingQuestions
        ? questionIntroRef.value || "Sebelum lanjut menyusun konsep, bantu kunci beberapa detail dulu:"
        : "")
    ).trim();
    const thoughtText = (aiRes.reasoning || aiRes.data?.thought || "").trim();
    if (thoughtText) {
      trace.push({
        id: "reasoning",
        type: "reasoning",
        label: "Proses berpikir",
        detail: aiRes.model,
        lines: thoughtText
          .split(/\n+|(?<=[.!?])\s+/)
          .map((s) => s.trim())
          .filter(Boolean)
          .slice(0, 6),
        status: "done",
        durationMs: aiRes.durationMs,
      });
    }

    const rawActions = Array.isArray(aiRes.data?.actions) ? aiRes.data.actions : [];
    const actions = mergeAndFilterActions(rawActions, toolActions, fetchedNewFeedRef.value, canSyncMeta);
    const suggestions =
      Array.isArray(aiRes.data?.suggestions) && aiRes.data.suggestions.length > 0
        ? aiRes.data.suggestions
            .filter((s) => s && typeof s.text === "string" && s.text.trim().length >= 3)
            .slice(0, 3)
            .map((s) => ({
              text: s.text.trim().slice(0, 48),
              tool:
                s.tool && (ALLOWED_TOOL_IDS as readonly string[]).includes(s.tool)
                  ? s.tool
                  : undefined,
            }))
        : buildContextSuggestions(message, tool, hasImages);

    const payload = finalizeAndSave({
      reply: finalReply,
      model: aiRes.model,
      actions,
      suggestions: hasPendingQuestions ? [] : suggestions,
      questions: hasPendingQuestions ? pendingQuestionsRef.value : undefined,
    });
    return NextResponse.json(payload);
}
