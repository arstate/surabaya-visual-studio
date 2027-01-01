"use client";

import { useCallback, useRef } from "react";
import {
  buildReferencedPostHints,
  consumeSseChatStream,
  referencedPostsToArchive,
} from "./chat-stream-utils";
import type { ModelOption, SkillId, ThinkingLevel, ToolId } from "./chat-config";
import type {
  ArchivePost,
  ChatAttachment,
  ChatMessage,
  ChatSessionSummary,
  ChatTraceNode,
  StudioModule,
  StudioUiCommand,
} from "@/types/studio";

export interface UseSendChatMessageOpts {
  input: string;
  setInput: React.Dispatch<React.SetStateAction<string>>;
  readyAttachments: ChatAttachment[];
  hasUploadingAttachments: boolean;
  setPendingAttachments: React.Dispatch<React.SetStateAction<import("./chat-config").PendingAttachment[]>>;
  clearPendingPreviews: (items: import("./chat-config").PendingAttachment[]) => void;
  selectedPosts: ArchivePost[];
  setSelectedPosts: React.Dispatch<React.SetStateAction<ArchivePost[]>>;
  setUploadNotice: React.Dispatch<React.SetStateAction<string>>;
  adjustHeight: (reset?: boolean) => void;
  loading: boolean;
  setLoading: React.Dispatch<React.SetStateAction<boolean>>;
  streamingMsgId: string | null;
  setStreamingMsgId: React.Dispatch<React.SetStateAction<string | null>>;
  messages: ChatMessage[];
  setMessages: React.Dispatch<React.SetStateAction<ChatMessage[]>>;
  selectedToolId: ToolId | null;
  selectedSkillIds: SkillId[];
  setSelectedSkillIds: React.Dispatch<React.SetStateAction<SkillId[]>>;
  selectedModel: ModelOption;
  selectedThinking: ThinkingLevel;
  activeSessionId: string | null;
  setActiveSessionId: React.Dispatch<React.SetStateAction<string | null>>;
  activeProjectId: string | null;
  setActiveProjectId: React.Dispatch<React.SetStateAction<string | null>>;
  setCompactSummary: React.Dispatch<React.SetStateAction<string>>;
  setFollowUpPool: React.Dispatch<React.SetStateAction<Array<{ text: string; tool?: ToolId }>>>;
  setSkillMenuOpen: React.Dispatch<React.SetStateAction<boolean>>;
  setToolMenuOpen: React.Dispatch<React.SetStateAction<boolean>>;
  setModelMenuOpen: React.Dispatch<React.SetStateAction<boolean>>;
  setPostPickerOpen: React.Dispatch<React.SetStateAction<boolean>>;
  setMobileSessionsOpen: React.Dispatch<React.SetStateAction<boolean>>;
  setShowJumpBottom: React.Dispatch<React.SetStateAction<boolean>>;
  abortRef: React.MutableRefObject<AbortController | null>;
  autoFollowRef: React.MutableRefObject<boolean>;
  streamPendingTextRef: React.MutableRefObject<string>;
  streamVisibleTextRef: React.MutableRefObject<string>;
  streamTimerRef: React.MutableRefObject<number | null>;
  resetStreamBuffer: () => void;
  drainStreamBuffer: () => string;
  flushStreamBuffer: () => void;
  pumpStreamBuffer: () => void;
  scheduleScrollToBottom: () => void;
  refreshSessions: (selectInitial?: boolean) => Promise<void>;
  onProjectsChanged?: () => void;
  setSessions?: React.Dispatch<React.SetStateAction<ChatSessionSummary[]>>;
}

export function useSendChatMessage(o: UseSendChatMessageOpts) {
  const {
    input,
    setInput,
    readyAttachments,
    hasUploadingAttachments,
    setPendingAttachments,
    clearPendingPreviews,
    selectedPosts,
    setSelectedPosts,
    setUploadNotice,
    adjustHeight,
    loading,
    setLoading,
    streamingMsgId,
    setStreamingMsgId,
    messages,
    setMessages,
    selectedToolId,
    selectedSkillIds,
    setSelectedSkillIds,
    selectedModel,
    selectedThinking,
    activeSessionId,
    setActiveSessionId,
    activeProjectId,
    setActiveProjectId,
    setCompactSummary,
    setFollowUpPool,
    setSkillMenuOpen,
    setToolMenuOpen,
    setModelMenuOpen,
    setPostPickerOpen,
    setMobileSessionsOpen,
    setShowJumpBottom,
    abortRef,
    autoFollowRef,
    streamPendingTextRef,
    streamVisibleTextRef,
    streamTimerRef,
    resetStreamBuffer,
    drainStreamBuffer,
    flushStreamBuffer,
    pumpStreamBuffer,
    scheduleScrollToBottom,
    refreshSessions,
    onProjectsChanged,
  } = o;

  const sendMessage = async (
    textRaw?: string,
    toolOverride?: ToolId | null,
    opts?: {
      replaceFromMessageId?: string;
      overridePosts?: ArchivePost[];
      overrideAttachments?: ChatAttachment[];
      questionReply?: {
        messageId: string;
        skipped?: boolean;
        answers: import("@/types/studio").ChatQuestionAnswer[];
      };
    },
  ) => {
    const text = (textRaw ?? input).trim();
    const isQuickPrompt = textRaw !== undefined && !opts?.replaceFromMessageId;
    const attachmentsToSend = opts?.overrideAttachments ?? (isQuickPrompt ? [] : readyAttachments);
    const postsToSend = opts?.overridePosts ?? (isQuickPrompt ? [] : selectedPosts);
    if (loading || streamingMsgId || (!isQuickPrompt && !opts?.replaceFromMessageId && hasUploadingAttachments)) return;
    if (!text && attachmentsToSend.length === 0 && postsToSend.length === 0) return;

    const displayText =
      text ||
      (postsToSend.length > 0
        ? `Tolong analisis ${postsToSend.length} postingan referensi ini.`
        : `Tolong tinjau ${attachmentsToSend.length} lampiran ini.`);
    const toolToSend = toolOverride !== undefined ? toolOverride : selectedToolId;
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    autoFollowRef.current = true;
    setShowJumpBottom(false);

    const referencedForUser = buildReferencedPostHints(postsToSend);

    const userMsg: ChatMessage = {
      id: `u_${Date.now()}`,
      role: "user",
      content: displayText,
      tool: toolToSend ?? undefined,
      attachments: attachmentsToSend.length > 0 ? attachmentsToSend : undefined,
      referencedPosts: referencedForUser.length > 0 ? referencedForUser : undefined,
      hiddenFromBubble: Boolean(opts?.questionReply),
      createdAt: new Date().toISOString(),
    };

    if (opts?.replaceFromMessageId) {
      const idx = messages.findIndex((m) => m.id === opts.replaceFromMessageId);
      setMessages(idx >= 0 ? [...messages.slice(0, idx), userMsg] : [...messages, userMsg]);
    } else if (opts?.questionReply) {
      const qr = opts.questionReply;
      setMessages((prev) => [
        ...prev.map((m) =>
          m.id === qr.messageId
            ? {
                ...m,
                questionAnswers: qr.answers,
                questionStatus: qr.skipped ? ("skipped" as const) : ("answered" as const),
              }
            : m,
        ),
        userMsg,
      ]);
    } else {
      setMessages((prev) => [...prev, userMsg]);
    }

    if (!opts?.replaceFromMessageId) {
      setInput("");
      if (!isQuickPrompt) {
        setPendingAttachments((prev) => {
          clearPendingPreviews(prev);
          return [];
        });
        setSelectedPosts([]);
        setUploadNotice("");
      }
      adjustHeight(true);
    }
    setSkillMenuOpen(false);
    setToolMenuOpen(false);
    setModelMenuOpen(false);
    setPostPickerOpen(false);
    setMobileSessionsOpen(false);
    setLoading(true);

    const skillsToSend = isQuickPrompt ? [] : selectedSkillIds;
    if (!opts?.replaceFromMessageId && !isQuickPrompt && skillsToSend.length > 0) {
      setSelectedSkillIds([]);
    }

    const partialOnAbortRef = { current: "" };
    try {
      const res = await fetch("/api/ai/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: ctrl.signal,
        body: JSON.stringify({
          sessionId: activeSessionId ?? undefined,
          activeProjectId,
          message: text,
          attachments: attachmentsToSend.length > 0 ? attachmentsToSend : undefined,
          selectedPostCodes: postsToSend.length > 0 ? postsToSend.map((p) => p.code) : undefined,
          selectedPostsMeta:
            postsToSend.length > 0
              ? referencedForUser.map((rp) => ({
                  code: rp.code,
                  source: rp.source,
                  title: rp.title.slice(0, 220),
                  thumb: rp.thumb.slice(0, 750),
                  mediaType: rp.mediaType,
                  permalink: rp.permalink.slice(0, 380),
                  likes: rp.likes,
                  comments: rp.comments,
                }))
              : undefined,
          replaceFromMessageId: opts?.replaceFromMessageId,
          questionReply: opts?.questionReply,
          stream: true,
          tool: toolToSend,
          skills: skillsToSend.length > 0 ? skillsToSend : undefined,
          model: selectedModel,
          thinking: selectedThinking,
        }),
      });
      if (res.status === 401 || res.status === 403) {
        const msg =
          res.status === 401
            ? "Sesi berakhir. Silakan masuk ulang untuk melanjutkan percakapan."
            : "Peran akun Anda tidak memiliki izin menjalankan tindakan ini.";
        setMessages((prev) => [
          ...prev,
          {
            id: `auth_${Date.now()}`,
            role: "assistant",
            content: msg,
            trace: [{ id: "auth-err", type: "data", label: "Akses ditolak", status: "error" }],
            createdAt: new Date().toISOString(),
          },
        ]);
        return;
      }

      const contentType = res.headers.get("content-type") || "";
      type ChatJsonResp = {
        ok?: boolean;
        sessionId?: string;
        activeProjectId?: string | null;
        userMessageId?: string;
        assistantMessageId?: string;
        referencedPosts?: ChatMessage["referencedPosts"];
        reply?: string;
        model?: string;
        actions?: Array<{
          type: StudioUiCommand["action"];
          target?: StudioModule;
          payload?: string;
          label: string;
        }>;
        suggestions?: Array<{ text: string; tool?: ToolId }>;
        questions?: ChatMessage["questions"];
        trace?: ChatTraceNode[];
        context?: { compactSummary: string };
        error?: string;
      };

      let finalData: ChatJsonResp | null = null;
      let streamErrorData: ChatJsonResp | null = null;
      let didNotifyProjectsChanged = false;
      const streamBotId = `a_${Date.now()}`;
      partialOnAbortRef.current = streamBotId;

      if (contentType.includes("text/event-stream") && res.body) {
        resetStreamBuffer();
        autoFollowRef.current = true;
        setShowJumpBottom(false);
        setStreamingMsgId(streamBotId);
        setMessages((prev) => [
          ...prev,
          {
            id: streamBotId,
            role: "assistant",
            content: "",
            createdAt: new Date().toISOString(),
          },
        ]);

        const streamResult = await consumeSseChatStream(res.body, {
      onTrace: (tr, refs) => {
        setMessages((prev) =>
          prev.map((m) => {
            if (m.id !== streamBotId) return m;
            const prevTrace = m.trace ?? [];
            const runningTools = prevTrace.filter((t) => t.id.startsWith("live-") && t.status === "running");
            const serverIds = new Set(tr.map((t) => t.id));
            // Keep previously streamed trace nodes if a later server event emits a smaller list
            // (e.g., transient reasoning-only update or non-empty delta).
            const preservedPrev = prevTrace.filter(
              (t) => !t.id.startsWith("live-") && !serverIds.has(t.id),
            );
            const mergedTrace = [
              ...preservedPrev,
              ...tr,
              ...runningTools.filter((t) => !serverIds.has(t.id)),
            ];
            return {
              ...m,
              trace: mergedTrace,
              referencedPosts: refs && refs.length > 0 ? refs : m.referencedPosts,
            };
          }),
        );
      },
          onDelta: (deltaText) => {
            if (!deltaText) return;
            streamPendingTextRef.current += deltaText;
            if (streamTimerRef.current === null) {
              pumpStreamBuffer();
            }
          },
          onQuestionPrompt: (ev) => {
            setMessages((prev) =>
              prev.map((m) =>
                m.id === streamBotId
                  ? {
                      ...m,
                      questions: ev.questions,
                      content: m.content || ev.intro || "",
                    }
                  : m,
              ),
            );
          },
          onToolProgress: (ev) => {
            const friendlyToolLabels: Record<string, string> = {
              web_search: "Mencari di web",
              get_radar_issues: "Baca Radar Isu",
              search_posts: "Cari postingan @surabaya",
              get_post_detail: "Cek detail postingan IG",
              fetch_ig_post: "Mengambil postingan IG",
              fetch_url: "Membaca tautan web",
              get_feed_analytics: "Hitung analitik feed",
              sync_meta_feed: "Sinkron feed @surabaya",
              list_reviews: "Lihat proyek review",
              get_project_detail: "Baca detail proyek",
              get_gsm_rules: "Baca aturan GSM v1.0",
              load_skill: "Memuat skill",
              search_chat_memory: "Cari riwayat obrolan",
              get_saved_references: "Baca Koleksi Tersimpan",
              search_ig_trends: "Cari tren akun IG",
              generate_brief_preview: "Menyusun pratinjau brief",
              evaluate_content_idea: "Menguji kelayakan ide",
              navigate_view: "Menyiapkan navigasi",
              create_project: "Membuat proyek baru",
              curate_moodboard: "Mengkurasi moodboard",
              update_project_brief_storyboard: "Memperbarui brief/shotlist",
              generate_storyboard_frame: "Membuat frame storyboard",
              generate_storyboard_frames_batch: "Generate batch frame storyboard",
              save_reference: "Menyimpan ke koleksi",
              ask_user_questions: "Menyiapkan pertanyaan klarifikasi",
              emit_ui_action: "Menyiapkan aksi UI",
            };
            const niceLabel = (ev.toolName && friendlyToolLabels[ev.toolName]) || ev.toolName || "Memproses alat";
            setMessages((prev) =>
              prev.map((m) => {
                if (m.id !== streamBotId) return m;
                const curTrace = [...(m.trace ?? [])];
                if (ev.phase === "start" && ev.toolName) {
                  const id = `live-${ev.callId || ev.toolName}`;
                  if (!curTrace.some((t) => t.id === id)) {
                    curTrace.push({
                      id,
                      type: "tool",
                      label: niceLabel,
                      status: "running",
                    });
                  }
                } else if (ev.phase === "done" && (ev.callId || ev.toolName)) {
                  if (
                    (ev.toolName === "create_project" ||
                      ev.toolName === "curate_moodboard" ||
                      ev.toolName === "update_project_brief_storyboard" ||
                      ev.toolName === "generate_storyboard_frame" ||
                      ev.toolName === "generate_storyboard_frames_batch") &&
                    !didNotifyProjectsChanged
                  ) {
                    didNotifyProjectsChanged = true;
                    onProjectsChanged?.();
                  }
                  const id = `live-${ev.callId || ev.toolName}`;
                  const filtered = curTrace.filter((t) =>
                    ev.callId ? t.id !== id : !(t.id === id || (t.id.startsWith("live-") && t.status === "running" && t.label === niceLabel)),
                  );
                  curTrace.length = 0;
                  curTrace.push(...filtered);
                } else if (ev.phase === "model_switch" && ev.model) {
                  curTrace.push({
                    id: `switch-${Date.now()}-${curTrace.length}`,
                    type: "reasoning",
                    label: `Alih model ke ${ev.model}`,
                    status: "done",
                  });
                }
                return { ...m, trace: curTrace };
              }),
            );
          },
        });
        const streamedText = drainStreamBuffer();
        finalData = streamResult.finalData as ChatJsonResp | null;
        streamErrorData = streamResult.errorData as ChatJsonResp | null;
        if (!finalData && !streamErrorData && streamedText) {
          streamErrorData = { error: "Aliran jawaban AI terputus sebelum selesai. Silakan klik Coba Lagi." };
        }
        setStreamingMsgId(null);
        resetStreamBuffer();
      } else {
        const json = (await res.json()) as ChatJsonResp;
        if (!res.ok || json.ok === false) streamErrorData = json;
        else finalData = json;
      }

      if (streamErrorData && !finalData) {
        if (streamErrorData.sessionId) {
          setActiveSessionId(streamErrorData.sessionId);
          try {
            window.localStorage.setItem("svs_active_ai_session", streamErrorData.sessionId);
          } catch {
            // ignore
          }
        }
        const errText =
          streamErrorData.error ||
          "Model AI sedang tidak terjangkau. Silakan klik Coba Lagi.";
        setMessages((prev) => {
          const syncedUser = prev.map((m) =>
            m.id === userMsg.id && streamErrorData?.userMessageId
              ? { ...m, id: streamErrorData.userMessageId }
              : m,
          );
          const hasStreamBot = syncedUser.some((m) => m.id === streamBotId);
          const errBot: ChatMessage = {
            id: `err_${Date.now()}`,
            role: "assistant",
            content: errText,
            model: "error",
            trace: streamErrorData?.trace?.length
              ? streamErrorData.trace
              : [
                  {
                    id: "ai-err",
                    type: "reasoning",
                    label: "Gagal menerima jawaban AI",
                    detail: errText.slice(0, 80),
                    status: "error",
                  },
                ],
            createdAt: new Date().toISOString(),
          };
          return hasStreamBot
            ? syncedUser.map((m) => (m.id === streamBotId ? errBot : m))
            : [...syncedUser, errBot];
        });
        void refreshSessions(false);
        return;
      }

      if (!finalData && contentType.includes("text/event-stream")) {
        setMessages((prev) => {
          const hasStreamBot = prev.some((m) => m.id === streamBotId);
          const errBot: ChatMessage = {
            id: `err_${Date.now()}`,
            role: "assistant",
            content: "Aliran jawaban AI terputus sebelum selesai. Silakan klik Coba Lagi.",
            model: "error",
            trace: [
              {
                id: "stream-eof",
                type: "reasoning",
                label: "Aliran terputus",
                status: "error",
              },
            ],
            createdAt: new Date().toISOString(),
          };
          return hasStreamBot
            ? prev.map((m) => (m.id === streamBotId ? errBot : m))
            : [...prev, errBot];
        });
        return;
      }

      if (finalData) {
        if (finalData.sessionId) {
          setActiveSessionId(finalData.sessionId);
          try {
            window.localStorage.setItem("svs_active_ai_session", finalData.sessionId);
          } catch {
            // ignore
          }
        }
        if (finalData.activeProjectId !== undefined) {
          setActiveProjectId(finalData.activeProjectId);
        }
        if (finalData.context) {
          setCompactSummary(finalData.context.compactSummary || "");
        }
        if (Array.isArray(finalData.suggestions) && finalData.suggestions.length > 0) {
          setFollowUpPool(finalData.suggestions.slice(0, 3));
        } else {
          setFollowUpPool([]);
        }
        const botId = finalData.assistantMessageId || streamBotId;
        const botContent = finalData.reply || finalData.error || "Maaf, pesan belum bisa diproses.";
        if (
          !didNotifyProjectsChanged &&
          finalData.trace?.some(
            (t) =>
              t.status === "done" &&
              (t.id.startsWith("tool-create-proj-") ||
                t.id.startsWith("tool-mb-") ||
                t.id.startsWith("tool-brf-") ||
                t.id.startsWith("tool-sl-") ||
                t.id.startsWith("tool-frm-") ||
                t.id.startsWith("tool-frmb-")),
          )
        ) {
          didNotifyProjectsChanged = true;
          onProjectsChanged?.();
        }
        setMessages((prev) => {
          const syncedUser = prev.map((m) =>
            m.id === userMsg.id
              ? {
                  ...m,
                  id: finalData?.userMessageId || m.id,
                  referencedPosts:
                    finalData?.referencedPosts && finalData.referencedPosts.length > 0
                      ? finalData.referencedPosts
                      : m.referencedPosts,
                }
              : m,
          );
          const hasStreamBot = syncedUser.some((m) => m.id === streamBotId);
            // Preserve any live/streamed trace nodes if finalData.trace omitted them
            const prevTrace = prev.find((m) => m.id === streamBotId)?.trace ?? [];
            const finalTrace = finalData?.trace ?? [];
            const finalIds = new Set(finalTrace.map((t) => t.id));
            const mergedFinalTrace = [
              ...finalTrace,
              ...prevTrace
                .filter((t) => !t.id.startsWith("live-") && !finalIds.has(t.id))
                .map((t) => (t.status === "running" ? { ...t, status: "done" as const } : t)),
            ];
            const botMsgFinal = {
              id: botId,
              role: "assistant" as const,
              content: botContent,
              referencedPosts:
                finalData?.referencedPosts && finalData.referencedPosts.length > 0
                  ? finalData.referencedPosts
                  : undefined,
              actions: finalData?.actions,
              questions: finalData?.questions,
              trace: mergedFinalTrace,
              model: finalData?.model,
              createdAt: new Date().toISOString(),
            };
            return hasStreamBot
              ? syncedUser.map((m) => (m.id === streamBotId ? botMsgFinal : m))
              : [...syncedUser, botMsgFinal];
        });
        void refreshSessions(false);
      }
    } catch (err) {
      const partialOnAbort = drainStreamBuffer();
      resetStreamBuffer();
      setStreamingMsgId(null);
      if ((err as { name?: string })?.name === "AbortError") {
        const abortTargetId = partialOnAbortRef.current;
        setMessages((prev) =>
          prev.map((m) => {
            if (abortTargetId && m.id === abortTargetId && partialOnAbort) {
              return {
                ...m,
                content: partialOnAbort,
                trace: m.trace?.map((t) =>
                  t.status === "running" ? { ...t, status: "error" as const } : t,
                ),
              };
            }
            return m.role === "assistant" && m.trace?.some((t) => t.status === "running")
              ? {
                  ...m,
                  trace: m.trace.map((t) =>
                    t.status === "running" ? { ...t, status: "error" as const } : t,
                  ),
                }
              : m;
          }),
        );
        return;
      }
      setMessages((prev) => [
        ...prev,
        {
          id: `e_${Date.now()}`,
          role: "assistant",
          content: "Koneksi terputus. Coba lagi sebentar.",
          trace: [
            {
              id: "net-err",
              type: "data",
              label: "Koneksi gagal",
              status: "error",
            },
          ],
          createdAt: new Date().toISOString(),
        },
      ]);
    } finally {
      if (abortRef.current === ctrl) {
        abortRef.current = null;
        setLoading(false);
      }
    }
  };

  const sendMessageRef = useRef(sendMessage);
  sendMessageRef.current = sendMessage;

  const handleQuickSend = useCallback((text: string, tool?: ToolId | null) => {
    void sendMessageRef.current(text, tool);
  }, []);

  const handleRegenerateLast = useCallback(() => {
    if (loading || streamingMsgId) return;
    const lastUserIdx = [...messages].reverse().findIndex((m) => m.role === "user");
    if (lastUserIdx === -1) return;
    const userIdx = messages.length - 1 - lastUserIdx;
    const targetUser = messages[userIdx];
    void sendMessageRef.current(targetUser.content, (targetUser.tool as ToolId | undefined) ?? null, {
      replaceFromMessageId: targetUser.id,
      overridePosts: referencedPostsToArchive(targetUser.referencedPosts),
      overrideAttachments: targetUser.attachments,
    });
  }, [loading, streamingMsgId, messages]);

  const handleEditAndResend = useCallback(
    (messageId: string, newContent: string) => {
      if (loading || streamingMsgId) return;
      const targetUser = messages.find((m) => m.id === messageId);
      void sendMessageRef.current(newContent, (targetUser?.tool as ToolId | undefined) ?? null, {
        replaceFromMessageId: messageId,
        overridePosts: referencedPostsToArchive(targetUser?.referencedPosts),
        overrideAttachments: targetUser?.attachments,
      });
    },
    [loading, streamingMsgId, messages],
  );

  return { sendMessage, handleQuickSend, handleRegenerateLast, handleEditAndResend };
}
