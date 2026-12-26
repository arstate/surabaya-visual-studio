"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  Menu,
  MessageSquarePlus,
  PanelLeftOpen,
  Paperclip,
  X,
} from "lucide-react";
import {
  ALL_AUTO_LEVELS,
  CHAT_TOOLS,
  DEFAULT_MODEL_CAPS,
  MODEL_OPTIONS,
  THINKING_META,
  type ModelCapInfo,
  type ModelOption,
  type ThinkingLevel,
  type ToolId,
} from "./ai-chat/chat-config";
import { ChatSessionSidebar } from "./ai-chat/ChatSessionSidebar";
import { ChatConversationStream } from "./ai-chat/ChatConversationStream";
import { ChatComposer } from "./ai-chat/ChatComposer";
import { useChatAttachments } from "./ai-chat/useChatAttachments";
import type {
  ArchivePost,
  ChatMessage,
  ChatSessionDetail,
  ChatSessionSummary,
  ChatTraceNode,
  StudioModule,
  StudioUiCommand,
} from "@/types/studio";

export function AiChatView({
  onExecuteAction,
  onOpenMobileMenu,
  feedCount,
}: {
  onExecuteAction: (action: {
    type: StudioUiCommand["action"];
    target?: StudioModule;
    payload?: string;
  }) => void;
  onOpenMobileMenu?: () => void;
  feedCount: number;
}) {
  const [sessions, setSessions] = useState<ChatSessionSummary[]>([]);
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [mobileSessionsOpen, setMobileSessionsOpen] = useState(false);
  const [loadingSessions, setLoadingSessions] = useState(true);
  const [compactSummary, setCompactSummary] = useState("");
  const [compacting, setCompacting] = useState(false);

  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState("");
  const {
    pendingAttachments,
    setPendingAttachments,
    uploadNotice,
    setUploadNotice,
    isDraggingFiles,
    clearPendingPreviews,
    handleFilesSelected,
    removePendingAttachment,
    handleComposerPaste,
    handleDragEnter,
    handleDragOver,
    handleDragLeave,
    handleDrop,
  } = useChatAttachments();
  const [lightboxImage, setLightboxImage] = useState<{ url: string; name: string } | null>(null);
  const [selectedToolId, setSelectedToolId] = useState<ToolId | null>(null);
  const [selectedModel, setSelectedModel] = useState<ModelOption>("auto");
  const [selectedThinking, setSelectedThinking] = useState<ThinkingLevel>("medium");
  const [modelCapsMap, setModelCapsMap] =
    useState<Record<"gemini-4-hydrogen" | "gemini-helium", ThinkingLevel[]>>(DEFAULT_MODEL_CAPS);
  const [loading, setLoading] = useState(false);
  const [typingMsgId, setTypingMsgId] = useState<string | null>(null);
  const [typingProgress, setTypingProgress] = useState(0);
  const [livePhase, setLivePhase] = useState<0 | 1 | 2 | 3>(0);
  const [toolMenuOpen, setToolMenuOpen] = useState(false);
  const [modelMenuOpen, setModelMenuOpen] = useState(false);
  const [postPickerOpen, setPostPickerOpen] = useState(false);
  const [selectedPosts, setSelectedPosts] = useState<ArchivePost[]>([]);
  const [followUpPool, setFollowUpPool] = useState<Array<{ text: string; tool?: ToolId }>>([]);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const toolMenuRef = useRef<HTMLDivElement>(null);
  const modelMenuRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const abortRef = useRef<AbortController | null>(null);
  const typingTimerRef = useRef<number | null>(null);
  const endRef = useRef<HTMLDivElement>(null);

  const activeTool = CHAT_TOOLS.find((t) => t.id === selectedToolId);
  const activeModelMeta =
    MODEL_OPTIONS.find((m) => m.id === selectedModel) ?? MODEL_OPTIONS[0];
  const availableThinkingLevels: ThinkingLevel[] =
    selectedModel === "offline"
      ? []
      : selectedModel === "auto"
        ? ALL_AUTO_LEVELS
        : modelCapsMap[selectedModel] ?? DEFAULT_MODEL_CAPS[selectedModel];
  const isEmpty = messages.length === 0 && !loading;

  useEffect(() => {
    let active = true;
    fetch("/api/health", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { modelCaps?: ModelCapInfo[] } | null) => {
        if (!active || !d?.modelCaps?.length) return;
        const next: Record<"gemini-4-hydrogen" | "gemini-helium", ThinkingLevel[]> = {
          ...DEFAULT_MODEL_CAPS,
        };
        for (const cap of d.modelCaps) {
          if (cap.id in next && cap.thinkingLevels?.length) {
            next[cap.id] = cap.thinkingLevels;
          }
        }
        setModelCapsMap(next);
      })
      .catch(() => {
        // Keep defaults
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem("svs_ai_thinking") as ThinkingLevel | null;
      if (saved && saved in THINKING_META) setSelectedThinking(saved);
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    if (
      availableThinkingLevels.length > 0 &&
      !availableThinkingLevels.includes(selectedThinking)
    ) {
      const fallback = availableThinkingLevels.includes("medium")
        ? "medium"
        : availableThinkingLevels[0];
      setSelectedThinking(fallback);
    }
  }, [availableThinkingLevels, selectedThinking]);

  const adjustHeight = useCallback((reset = false) => {
    const el = textareaRef.current;
    if (!el) return;
    const baseH = window.innerWidth < 640 ? 48 : 50;
    el.style.height = `${baseH}px`;
    if (!reset) {
      const next = Math.min(180, Math.max(baseH, el.scrollHeight));
      el.style.height = `${next}px`;
      el.style.overflowY = el.scrollHeight > 180 ? "auto" : "hidden";
    } else {
      el.style.overflowY = "hidden";
    }
  }, []);

  const loadSessionDetail = useCallback(async (id: string) => {
    try {
      const res = await fetch(`/api/ai/sessions/${encodeURIComponent(id)}`, {
        cache: "no-store",
      });
      if (!res.ok) return;
      const data = (await res.json()) as { ok: boolean; session?: ChatSessionDetail };
      if (!data.ok || !data.session) return;
      setPendingAttachments((prev) => {
        for (const item of prev) {
          if (item.previewUrl) URL.revokeObjectURL(item.previewUrl);
        }
        return [];
      });
      setUploadNotice("");
      setActiveSessionId(data.session.id);
      const savedBot = data.session.messages ?? [];
      setMessages(savedBot);
      setTypingMsgId(null);
      setTypingProgress(0);
      if (typingTimerRef.current) {
        window.clearInterval(typingTimerRef.current);
        typingTimerRef.current = null;
      }
      setCompactSummary(data.session.compactSummary || "");
      setFollowUpPool([]);
      if (
        data.session.model === "auto" ||
        data.session.model === "gemini-4-hydrogen" ||
        data.session.model === "gemini-helium" ||
        data.session.model === "offline"
      ) {
        setSelectedModel(data.session.model);
      }
      try {
        window.localStorage.setItem("svs_active_ai_session", data.session.id);
      } catch {
        // Ignore quota errors
      }
    } catch {
      // Transient fetch failure
    }
  }, []);

  const refreshSessions = useCallback(
    async (selectInitial = false) => {
      try {
        const res = await fetch("/api/ai/sessions", { cache: "no-store" });
        if (!res.ok) {
          setLoadingSessions(false);
          return;
        }
        const data = (await res.json()) as { ok: boolean; sessions?: ChatSessionSummary[] };
        const list = data.sessions ?? [];
        setSessions(list);
        if (selectInitial && list.length > 0) {
          let preferredId = list[0].id;
          try {
            const saved = window.localStorage.getItem("svs_active_ai_session");
            if (saved && list.some((s) => s.id === saved)) preferredId = saved;
          } catch {
            // ignore
          }
          await loadSessionDetail(preferredId);
        }
      } catch {
        // Offline
      } finally {
        setLoadingSessions(false);
      }
    },
    [loadSessionDetail],
  );

  useEffect(() => {
    void refreshSessions(true);
  }, [refreshSessions]);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
      if (typingTimerRef.current) window.clearInterval(typingTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (!loading) {
      setLivePhase(0);
      return;
    }
    setLivePhase(0);
    const t1 = window.setTimeout(() => setLivePhase(1), 650);
    const t2 = window.setTimeout(() => setLivePhase(2), 1850);
    const t3 = window.setTimeout(() => setLivePhase(3), 3600);
    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
      window.clearTimeout(t3);
    };
  }, [loading]);

  const startTypingReveal = useCallback((msgId: string, fullText: string) => {
    if (typingTimerRef.current) {
      window.clearInterval(typingTimerRef.current);
      typingTimerRef.current = null;
    }
    const reduced =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    if (reduced || fullText.length <= 8) {
      setTypingMsgId(null);
      setTypingProgress(fullText.length);
      return;
    }
    setTypingMsgId(msgId);
    setTypingProgress(0);
    // Adaptive smooth pace (~1.2s–2.6s total regardless of reply length)
    const step = Math.max(3, Math.ceil(fullText.length / 75));
    let cursor = 0;
    typingTimerRef.current = window.setInterval(() => {
      cursor = Math.min(fullText.length, cursor + step);
      setTypingProgress(cursor);
      if (cursor >= fullText.length) {
        if (typingTimerRef.current) window.clearInterval(typingTimerRef.current);
        typingTimerRef.current = null;
        setTypingMsgId(null);
      }
    }, 22);
  }, []);

  useEffect(() => {
    if (!isEmpty) {
      const id = window.requestAnimationFrame(() => {
        endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
      });
      return () => window.cancelAnimationFrame(id);
    }
  }, [messages.length, loading, typingProgress, isEmpty]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (lightboxImage) {
          setLightboxImage(null);
          return;
        }
        if (mobileSessionsOpen) setMobileSessionsOpen(false);
        if (toolMenuOpen) setToolMenuOpen(false);
        if (modelMenuOpen) setModelMenuOpen(false);
        if (loading) {
          abortRef.current?.abort();
          abortRef.current = null;
          setLoading(false);
        }
      }
    };
    const onMouseDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (toolMenuOpen && toolMenuRef.current && !toolMenuRef.current.contains(target)) {
        setToolMenuOpen(false);
      }
      if (modelMenuOpen && modelMenuRef.current && !modelMenuRef.current.contains(target)) {
        setModelMenuOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    document.addEventListener("mousedown", onMouseDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("mousedown", onMouseDown);
    };
  }, [lightboxImage, mobileSessionsOpen, toolMenuOpen, modelMenuOpen, loading]);

  const hasUploadingAttachments = pendingAttachments.some((p) => p.uploading);
  const readyAttachments = pendingAttachments
    .filter((p) => Boolean(p.uploaded))
    .map((p) => p.uploaded!);
  const isBusy = loading || Boolean(typingMsgId);
  const canSend =
    !isBusy &&
    !hasUploadingAttachments &&
    (input.trim().length > 0 || readyAttachments.length > 0 || selectedPosts.length > 0);

  const handleNewSession = () => {
    abortRef.current?.abort();
    abortRef.current = null;
    setLoading(false);
    setActiveSessionId(null);
    setMessages([]);
    setTypingMsgId(null);
    setTypingProgress(0);
    if (typingTimerRef.current) {
      window.clearInterval(typingTimerRef.current);
      typingTimerRef.current = null;
    }
    setCompactSummary("");
    setFollowUpPool([]);
    setPendingAttachments((prev) => {
      clearPendingPreviews(prev);
      return [];
    });
    setSelectedPosts([]);
    setPostPickerOpen(false);
    setUploadNotice("");
    setMobileSessionsOpen(false);
    setToolMenuOpen(false);
    setModelMenuOpen(false);
    try {
      window.localStorage.removeItem("svs_active_ai_session");
    } catch {
      // ignore
    }
    textareaRef.current?.focus();
  };

  const handleDeleteSession = async (id: string) => {
    try {
      const res = await fetch(`/api/ai/sessions/${encodeURIComponent(id)}`, {
        method: "DELETE",
      });
      if (!res.ok) return;
      setConfirmDeleteId(null);
      const remaining = sessions.filter((s) => s.id !== id);
      setSessions(remaining);
      if (activeSessionId === id) {
        if (remaining.length > 0) {
          await loadSessionDetail(remaining[0].id);
        } else {
          handleNewSession();
        }
      }
    } catch {
      // ignore
    }
  };

  const handleCompactNow = async () => {
    if (!activeSessionId || compacting || messages.length < 3) return;
    setCompacting(true);
    try {
      const res = await fetch(`/api/ai/sessions/${encodeURIComponent(activeSessionId)}/compact`, {
        method: "POST",
      });
      const data = (await res.json()) as {
        ok?: boolean;
        compacted?: boolean;
        summary?: string;
        compactedCount?: number;
      };
      if (data.ok && data.compacted) {
        setCompactSummary(data.summary || "");
        setMessages((prev) => [
          ...prev,
          {
            id: `cmp_${Date.now()}`,
            role: "assistant",
            content: "Riwayat lama diringkas agar percakapan tetap ringan.",
            trace: [
              {
                id: "manual-compact",
                type: "tool",
                label: "Ringkas percakapan",
                detail: `${data.compactedCount ?? 0} pesan diringkas`,
                status: "done",
              },
            ],
            createdAt: new Date().toISOString(),
          },
        ]);
      }
    } catch {
      // ignore
    } finally {
      setCompacting(false);
    }
  };

  const stopRequest = () => {
    if (typingTimerRef.current) {
      window.clearInterval(typingTimerRef.current);
      typingTimerRef.current = null;
      setTypingMsgId(null);
      setTypingProgress(Number.MAX_SAFE_INTEGER);
    }
    if (!loading) {
      textareaRef.current?.focus();
      return;
    }
    abortRef.current?.abort();
    abortRef.current = null;
    setLoading(false);
    setMessages((prev) => [
      ...prev,
      {
        id: `s_${Date.now()}`,
        role: "assistant",
        content: "Permintaan dihentikan.",
        trace: [
          {
            id: "stopped",
            type: "reasoning",
            label: "Dihentikan pengguna",
            status: "error",
          },
        ],
        createdAt: new Date().toISOString(),
      },
    ]);
    textareaRef.current?.focus();
  };

  const sendMessage = async (textRaw?: string, toolOverride?: ToolId | null) => {
    const text = (textRaw ?? input).trim();
    const isQuickPrompt = textRaw !== undefined;
    const attachmentsToSend = isQuickPrompt ? [] : readyAttachments;
    const postsToSend = isQuickPrompt ? [] : selectedPosts;
    if (loading || typingMsgId || (!isQuickPrompt && hasUploadingAttachments)) return;
    if (!text && attachmentsToSend.length === 0 && postsToSend.length === 0) return;

    const displayText =
      text ||
      (postsToSend.length > 0
        ? `Tolong analisis ${postsToSend.length} postingan @surabaya ini.`
        : `Tolong tinjau ${attachmentsToSend.length} lampiran ini.`);
    const toolToSend = toolOverride !== undefined ? toolOverride : selectedToolId;
    const ctrl = new AbortController();
    abortRef.current = ctrl;

    const userMsg: ChatMessage = {
      id: `u_${Date.now()}`,
      role: "user",
      content: displayText,
      tool: toolToSend ?? undefined,
      attachments: attachmentsToSend.length > 0 ? attachmentsToSend : undefined,
      createdAt: new Date().toISOString(),
    };
    const nextHistory = [...messages, userMsg];
    setMessages(nextHistory);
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
    setToolMenuOpen(false);
    setModelMenuOpen(false);
    setPostPickerOpen(false);
    setMobileSessionsOpen(false);
    setLoading(true);

    try {
      const res = await fetch("/api/ai/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: ctrl.signal,
        body: JSON.stringify({
          sessionId: activeSessionId ?? undefined,
          message: text,
          attachments: attachmentsToSend.length > 0 ? attachmentsToSend : undefined,
          selectedPostCodes: postsToSend.length > 0 ? postsToSend.map((p) => p.code) : undefined,
          tool: toolToSend,
          model: selectedModel,
          thinking: selectedModel === "offline" ? undefined : selectedThinking,
          history: nextHistory.slice(-16).map((m) => ({
            role: m.role,
            content: m.content,
          })),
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
      const data = (await res.json()) as {
        ok?: boolean;
        sessionId?: string;
        assistantMessageId?: string;
        reply?: string;
        actions?: Array<{
          type: StudioUiCommand["action"];
          target?: StudioModule;
          payload?: string;
          label: string;
        }>;
        suggestions?: Array<{ text: string; tool?: ToolId }>;
        trace?: ChatTraceNode[];
        context?: {
          compactSummary: string;
        };
        error?: string;
      };

      if (data.sessionId) {
        setActiveSessionId(data.sessionId);
        try {
          window.localStorage.setItem("svs_active_ai_session", data.sessionId);
        } catch {
          // ignore
        }
      }
      if (data.context) {
        setCompactSummary(data.context.compactSummary || "");
      }
      if (Array.isArray(data.suggestions) && data.suggestions.length > 0) {
        setFollowUpPool(data.suggestions.slice(0, 3));
      } else {
        setFollowUpPool([]);
      }

      const botId = data.assistantMessageId || `a_${Date.now()}`;
      const botContent = data.reply || data.error || "Maaf, pesan belum bisa diproses.";
      const botMsg: ChatMessage = {
        id: botId,
        role: "assistant",
        content: botContent,
        actions: data.actions,
        trace: data.trace,
        createdAt: new Date().toISOString(),
      };
      setMessages((prev) => [...prev, botMsg]);
      startTypingReveal(botId, botContent);
      void refreshSessions(false);

      // Navigasi hanya dilakukan ketika pengguna mengklik tombol aksi secara eksplisit.
    } catch (err) {
      if ((err as { name?: string })?.name === "AbortError") return;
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
      if (abortRef.current === ctrl) abortRef.current = null;
      setLoading(false);
    }
  };

  const liveNodes: ChatTraceNode[] = [
    {
      id: "live-data",
      type: "data",
      label: activeTool?.id === "sync" ? "Memperbarui data @surabaya" : "Membaca data @surabaya",
      detail: `${feedCount} unggahan`,
      status: livePhase >= 1 ? "done" : "running",
    },
    ...(livePhase >= 1
      ? [
          {
            id: "live-tool",
            type: "tool" as const,
            label: activeTool ? `Memeriksa mode ${activeTool.label}` : "Memeriksa alat & konteks",
            detail: selectedPosts.length > 0 ? `${selectedPosts.length} postingan` : "Otomatis",
            status: (livePhase >= 2 ? "done" : "running") as ChatTraceNode["status"],
          },
        ]
      : []),
    ...(livePhase >= 2
      ? [
          {
            id: "live-think",
            type: "reasoning" as const,
            label: livePhase >= 3 ? "Merapikan jawaban akhir" : "Menganalisis & berpikir",
            detail:
              activeModelMeta.label +
              (selectedModel !== "offline" ? ` · ${THINKING_META[selectedThinking].label}` : ""),
            lines: [
              livePhase >= 3
                ? "Menyusun poin terstruktur dan tautan aksi sesuai data terbaru…"
                : "Menghubungkan data feed, panduan visual, dan pertanyaan kamu…",
            ],
            status: "running" as const,
          },
        ]
      : []),
  ];

  const sessionSidebarContent = (
    <ChatSessionSidebar
      sessions={sessions}
      activeSessionId={activeSessionId}
      loadingSessions={loadingSessions}
      confirmDeleteId={confirmDeleteId}
      compacting={compacting}
      messageCount={messages.length}
      onClose={() => {
        setSidebarOpen(false);
        setMobileSessionsOpen(false);
      }}
      onNewSession={handleNewSession}
      onSelectSession={(id) => {
        setMobileSessionsOpen(false);
        void loadSessionDetail(id);
      }}
      onConfirmDelete={setConfirmDeleteId}
      onDeleteSession={(id) => void handleDeleteSession(id)}
      onCompactNow={() => void handleCompactNow()}
    />
  );

  const composer = (
    <ChatComposer
      input={input}
      isEmpty={isEmpty}
      loading={loading}
      typingMsgId={typingMsgId}
      canSend={canSend}
      activeTool={activeTool}
      selectedToolId={selectedToolId}
      selectedModel={selectedModel}
      selectedThinking={selectedThinking}
      activeModelMeta={activeModelMeta}
      availableThinkingLevels={availableThinkingLevels}
      selectedPosts={selectedPosts}
      pendingAttachments={pendingAttachments}
      uploadNotice={uploadNotice}
      postPickerOpen={postPickerOpen}
      toolMenuOpen={toolMenuOpen}
      modelMenuOpen={modelMenuOpen}
      textareaRef={textareaRef}
      fileInputRef={fileInputRef}
      toolMenuRef={toolMenuRef}
      modelMenuRef={modelMenuRef}
      onInputChange={setInput}
      onAdjustHeight={adjustHeight}
      onComposerPaste={handleComposerPaste}
      onFilesSelected={handleFilesSelected}
      onRemovePendingAttachment={removePendingAttachment}
      onOpenImage={setLightboxImage}
      onSelectedPostsChange={setSelectedPosts}
      onSetPostPickerOpen={setPostPickerOpen}
      onSetToolMenuOpen={setToolMenuOpen}
      onSetModelMenuOpen={setModelMenuOpen}
      onSelectTool={setSelectedToolId}
      onSelectModel={setSelectedModel}
      onSelectThinking={(lvl) => {
        setSelectedThinking(lvl);
        try {
          window.localStorage.setItem("svs_ai_thinking", lvl);
        } catch {
          // ignore
        }
      }}
      onSendMessage={(text, tool) => void sendMessage(text, tool)}
      onStopRequest={stopRequest}
    />
  );

  return (
    <section
      onDragEnter={handleDragEnter}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      className="relative flex h-full min-h-0 flex-1 overflow-hidden bg-[#141414] text-[#F4F1EC]"
      style={{
        backgroundImage:
          "radial-gradient(ellipse at 14% 0%, rgba(190,41,48,0.08), transparent 46%), radial-gradient(ellipse at 92% 100%, rgba(246,186,66,0.06), transparent 42%)",
      }}
    >
      {/* Drag & drop overlay */}
      {isDraggingFiles ? (
        <div className="ai-backdrop-in pointer-events-none fixed inset-0 z-40 flex items-center justify-center bg-[#141414]/80 p-6 backdrop-blur-xs">
          <div className="flex flex-col items-center gap-2 rounded-3xl border-2 border-dashed border-[#F6BA42] bg-[#1C1B19]/95 px-10 py-8 text-center shadow-2xl">
            <Paperclip className="h-7 w-7 text-[#F6BA42]" />
            <p className="text-sm font-bold text-[#F4F1EC]">Lepaskan berkas di sini</p>
            <p className="text-xs text-[#9E988F]">Gambar, PDF, TXT, CSV, JSON, atau dokumen Office (maks 10 MB)</p>
          </div>
        </div>
      ) : null}

      {/* Image lightbox */}
      {lightboxImage ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Pratinjau ${lightboxImage.name}`}
          onClick={() => setLightboxImage(null)}
          className="ai-backdrop-in fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-4 backdrop-blur-xs"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="ai-msg-in relative max-h-[88vh] max-w-[92vw] overflow-hidden rounded-2xl border border-[#35322D] bg-[#141414] shadow-2xl"
          >
            <div className="flex items-center justify-between gap-3 border-b border-[#2C2A26] px-4 py-2.5">
              <p className="truncate text-xs font-semibold text-[#F4F1EC]">{lightboxImage.name}</p>
              <button
                type="button"
                onClick={() => setLightboxImage(null)}
                aria-label="Tutup pratinjau"
                className="ai-btn-press inline-flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-lg text-[#B8B2A9] hover:bg-white/10 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <img
              src={lightboxImage.url}
              alt={lightboxImage.name}
              className="block max-h-[78vh] max-w-[90vw] object-contain"
            />
          </div>
        </div>
      ) : null}
      {/* Desktop Left Sessions Sidebar */}
      <aside
        aria-hidden={!sidebarOpen}
        className={`ai-sidebar-panel hidden h-full shrink-0 overflow-hidden border-r border-[#24221F] md:block ${
          sidebarOpen ? "w-[236px] opacity-100" : "w-0 border-r-transparent opacity-0 pointer-events-none"
        }`}
      >
        <div className="h-full w-[236px]">{sessionSidebarContent}</div>
      </aside>

      {/* Mobile Sessions Drawer */}
      {mobileSessionsOpen ? (
        <div className="fixed inset-0 z-50 flex md:hidden">
          <div
            className="ai-backdrop-in fixed inset-0 bg-black/60 backdrop-blur-xs"
            onClick={() => setMobileSessionsOpen(false)}
          />
          <div className="ai-drawer-in relative z-10 h-full w-[264px] border-r border-[#2C2A26] shadow-2xl">
            {sessionSidebarContent}
          </div>
        </div>
      ) : null}

      {/* Main Chat Pane */}
      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        {/* Minimal Console Header */}
        <div className="flex h-14 shrink-0 items-center justify-between gap-2 border-b border-[#24221F] px-3 sm:px-5">
          <div className="flex min-w-0 items-center gap-2 text-xs">
            {onOpenMobileMenu ? (
              <button
                type="button"
                onClick={onOpenMobileMenu}
                aria-label="Buka menu navigasi"
                className="ai-btn-press inline-flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-xl border border-[#2F2C28] bg-[#1F1E1C] text-[#EDE9E1] hover:border-[#4A463F] lg:hidden"
              >
                <Menu className="h-4 w-4" />
              </button>
            ) : null}

            {/* Desktop reopen sidebar toggle */}
            {!sidebarOpen ? (
              <button
                type="button"
                onClick={() => setSidebarOpen(true)}
                title="Buka riwayat"
                aria-label="Buka panel riwayat"
                className="ai-btn-press ai-icon-pop hidden h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-lg border border-[#2F2C28] bg-[#1F1E1C] text-[#C9C3BA] hover:border-[#F6BA42]/45 hover:text-white md:inline-flex"
              >
                <PanelLeftOpen className="h-4 w-4" />
              </button>
            ) : null}

            {/* Mobile open sessions drawer */}
            <button
              type="button"
              onClick={() => setMobileSessionsOpen(true)}
              aria-label="Buka riwayat percakapan"
              className="ai-btn-press inline-flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-xl border border-[#2F2C28] bg-[#1F1E1C] text-[#EDE9E1] hover:border-[#4A463F] md:hidden"
            >
              <PanelLeftOpen className="h-4 w-4" />
            </button>

            <h1 className="truncate text-sm font-semibold text-[#EDE9E1]">
              Asisten Surabaya Studio
            </h1>
          </div>

          <button
            type="button"
            onClick={handleNewSession}
            title="Obrolan baru"
            aria-label="Mulai obrolan baru"
            className={`ai-btn-press ai-icon-pop inline-flex h-8 shrink-0 cursor-pointer items-center gap-1.5 rounded-full border border-[#2F2C28] bg-[#1F1E1C] px-2.5 text-[11px] font-medium text-[#D8D3CA] hover:border-[#F6BA42]/50 hover:text-white ${
              sidebarOpen ? "md:hidden" : ""
            }`}
          >
            <MessageSquarePlus className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Baru</span>
          </button>
        </div>

        {isEmpty ? (
          <div className="ai-hero-in flex flex-1 flex-col items-center justify-center px-4 pb-24 pt-6 sm:px-8 lg:pb-10">
            <div className="mb-6 max-w-[520px] text-center">
              <h2
                className="ai-hero-in text-balance text-2xl font-bold tracking-tight text-[#F4F1EC] sm:text-[28px]"
                style={{ animationDelay: "40ms" }}
              >
                Mau analisis atau susun apa hari ini?
              </h2>
              <p
                className="ai-hero-in mt-1.5 text-xs leading-relaxed text-[#9E988F] sm:text-[13px]"
                style={{ animationDelay: "110ms" }}
              >
                Tanya tren unggahan @surabaya, uji ide konten, atau susun brief 5 slide.
              </p>
            </div>
            <div className="ai-hero-in w-full" style={{ animationDelay: "160ms" }}>
              {composer}
            </div>
          </div>
        ) : (
          <>
            {/* Conversation Stream */}
            <ChatConversationStream
              messages={messages}
              compactSummary={compactSummary}
              loading={loading}
              typingMsgId={typingMsgId}
              typingProgress={typingProgress}
              followUpPool={followUpPool}
              livePhase={livePhase}
              liveNodes={liveNodes}
              endRef={endRef}
              onOpenImage={setLightboxImage}
              onExecuteAction={onExecuteAction}
              onSendMessage={(text, tool) => void sendMessage(text, tool)}
            />

            {/* Bottom Composer */}
            <div className="ai-dock-in shrink-0 px-4 pb-24 pt-2 sm:px-10 lg:pb-6">
              {composer}
            </div>
          </>
        )}
      </div>
    </section>
  );
}
