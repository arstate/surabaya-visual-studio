"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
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
  type SkillId,
  type SpecificModelId,
  type ThinkingLevel,
  type ToolId,
} from "./ai-chat/chat-config";
import { ChatSessionSidebar } from "./ai-chat/ChatSessionSidebar";
import { ChatConversationStream } from "./ai-chat/ChatConversationStream";
import { ChatComposer } from "./ai-chat/ChatComposer";
import { LocalMcpDrawer } from "./ai-chat/LocalMcpDrawer";
import { QuestionPopupCard } from "./ai-chat/QuestionPopupCard";
import { useChatAttachments } from "./ai-chat/useChatAttachments";
import { useSmoothStream } from "./ai-chat/useSmoothStream";
import { useChatSessions } from "./ai-chat/useChatSessions";
import { useSendChatMessage } from "./ai-chat/useSendChatMessage";
import { buildLiveTraceNodes } from "./ai-chat/chat-stream-utils";
import type {
  ArchivePost,
  ChatMessage,
  ChatTraceNode,
  StudioModule,
  StudioUiCommand,
} from "@/types/studio";

export function AiChatView({
  onExecuteAction,
  onOpenMobileMenu,
  onProjectsChanged,
  feedCount,
}: {
  onExecuteAction: (action: {
    type: StudioUiCommand["action"];
    target?: StudioModule;
    payload?: string;
  }) => void;
  onOpenMobileMenu?: () => void;
  onProjectsChanged?: () => void;
  feedCount: number;
}) {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [mobileSessionsOpen, setMobileSessionsOpen] = useState(false);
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
  const [selectedSkillIds, setSelectedSkillIds] = useState<SkillId[]>([]);
  const [selectedModel, setSelectedModel] = useState<ModelOption>("auto");
  const [selectedThinking, setSelectedThinking] = useState<ThinkingLevel>("medium");
  const [modelCapsMap, setModelCapsMap] =
    useState<Record<SpecificModelId, ThinkingLevel[]>>(DEFAULT_MODEL_CAPS);
  const [loading, setLoading] = useState(false);
  const [streamingMsgId, setStreamingMsgId] = useState<string | null>(null);
  const [livePhase, setLivePhase] = useState<0 | 1 | 2 | 3>(0);
  const [showJumpBottom, setShowJumpBottom] = useState(false);
  const [skillMenuOpen, setSkillMenuOpen] = useState(false);
  const [toolMenuOpen, setToolMenuOpen] = useState(false);
  const [modelMenuOpen, setModelMenuOpen] = useState(false);
  const [postPickerOpen, setPostPickerOpen] = useState(false);
  const [selectedPosts, setSelectedPosts] = useState<ArchivePost[]>([]);
  const [activeProjectId, setActiveProjectId] = useState<string | null>(null);
  const [followUpPool, setFollowUpPool] = useState<Array<{ text: string; tool?: ToolId }>>([]);
  const [alignComposerLeft, setAlignComposerLeft] = useState(false);
  const [mcpDrawerOpen, setMcpDrawerOpen] = useState(false);
  const [mcpSummary, setMcpSummary] = useState({ onlineCount: 0, serverCount: 0, pendingApprovals: 0 });

  const skillMenuRef = useRef<HTMLDivElement>(null);
  const toolMenuRef = useRef<HTMLDivElement>(null);
  const modelMenuRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const abortRef = useRef<AbortController | null>(null);

  const isEmpty = messages.length === 0 && !loading;
  const {
    scrollRef,
    streamContentRef,
    endRef,
    autoFollowRef,
    isStreamingRef,
    streamPendingTextRef,
    streamVisibleTextRef,
    streamTimerRef,
    streamStore,
    scheduleScrollToBottom,
    resetStreamBuffer,
    drainStreamBuffer,
    flushStreamBuffer,
    pumpStreamBuffer,
    handleStreamScroll,
    jumpToBottom,
  } = useSmoothStream({
    onShowJumpBottomChange: setShowJumpBottom,
    loading,
    isEmpty,
    streamingMsgId,
    messagesLength: messages.length,
  });

  const {
    sessions,
    setSessions,
    activeSessionId,
    setActiveSessionId,
    loadingSessions,
    compactSummary,
    setCompactSummary,
    compacting,
    confirmDeleteId,
    setConfirmDeleteId,
    loadSessionDetail,
    refreshSessions,
    handleNewSession,
    handleDeleteSession,
    handleRenameSession,
    handleExportSession,
    handleCompactNow,
  } = useChatSessions({
    abortRef,
    flushStreamBuffer,
    autoFollowRef,
    textareaRef,
    messages,
    setMessages,
    setLoading,
    setStreamingMsgId,
    setAlignComposerLeft,
    setShowJumpBottom,
    setFollowUpPool,
    setPendingAttachments,
    clearPendingPreviews,
    setSelectedPosts,
    setPostPickerOpen,
    setActiveProjectId,
    setUploadNotice,
    setMobileSessionsOpen,
    setToolMenuOpen,
    setModelMenuOpen,
    setSelectedModel,
  });

  const activeSessionIdRef = useRef(activeSessionId);
  activeSessionIdRef.current = activeSessionId;

  const activeTool = CHAT_TOOLS.find((t) => t.id === selectedToolId);
  const activeModelMeta =
    MODEL_OPTIONS.find((m) => m.id === selectedModel) ?? MODEL_OPTIONS[0];
  const availableThinkingLevels: ThinkingLevel[] =
    selectedModel === "auto"
      ? ALL_AUTO_LEVELS
      : modelCapsMap[selectedModel] ?? DEFAULT_MODEL_CAPS[selectedModel];

  useEffect(() => {
    let active = true;
    fetch("/api/health", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { modelCaps?: ModelCapInfo[] } | null) => {
        if (!active || !d?.modelCaps?.length) return;
        const next: Record<SpecificModelId, ThinkingLevel[]> = {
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

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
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

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (lightboxImage) {
          setLightboxImage(null);
          return;
        }
        if (mobileSessionsOpen || skillMenuOpen || toolMenuOpen || modelMenuOpen) {
          setMobileSessionsOpen(false);
          setSkillMenuOpen(false);
          setToolMenuOpen(false);
          setModelMenuOpen(false);
          return;
        }
        if (loading) {
          abortRef.current?.abort();
          abortRef.current = null;
          setLoading(false);
        }
      }
    };
    const onMouseDown = (e: MouseEvent) => {
      const target = e.target as Node;
      const inPortalMenu =
        target instanceof Element && Boolean(target.closest("[data-composer-portal]"));
      if (skillMenuOpen && skillMenuRef.current && !skillMenuRef.current.contains(target) && !inPortalMenu) {
        setSkillMenuOpen(false);
      }
      if (toolMenuOpen && toolMenuRef.current && !toolMenuRef.current.contains(target) && !inPortalMenu) {
        setToolMenuOpen(false);
      }
      if (modelMenuOpen && modelMenuRef.current && !modelMenuRef.current.contains(target) && !inPortalMenu) {
        setModelMenuOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    document.addEventListener("mousedown", onMouseDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("mousedown", onMouseDown);
    };
  }, [lightboxImage, mobileSessionsOpen, skillMenuOpen, toolMenuOpen, modelMenuOpen, loading]);

  const hasUploadingAttachments = pendingAttachments.some((p) => p.uploading);
  const readyAttachments = pendingAttachments
    .filter((p) => Boolean(p.uploaded))
    .map((p) => p.uploaded!);
  const isBusy = loading || Boolean(streamingMsgId);
  const canSend =
    !isBusy &&
    !hasUploadingAttachments &&
    (input.trim().length > 0 || readyAttachments.length > 0 || selectedPosts.length > 0);

  const stopRequest = () => {
    if (!loading && !streamingMsgId) {
      textareaRef.current?.focus();
      return;
    }
    abortRef.current?.abort();
    abortRef.current = null;
    flushStreamBuffer();
    setLoading(false);
    setStreamingMsgId(null);
    setMessages((prev) => {
      const hasPlaceholder = streamingMsgId && prev.some((m) => m.id === streamingMsgId);
      if (hasPlaceholder) {
        return prev.map((m) =>
          m.id === streamingMsgId
            ? {
                ...m,
                content: m.content.trim()
                  ? `${m.content.trim()}\n\n*(Permintaan dihentikan.)*`
                  : "Permintaan dihentikan.",
                trace: (m.trace ?? []).map((t) =>
                  t.status === "running" ? { ...t, status: "done" as const } : t,
                ),
              }
            : m,
        );
      }
      return [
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
      ];
    });
    textareaRef.current?.focus();
  };


  const { sendMessage, handleQuickSend, handleRegenerateLast, handleEditAndResend } =
    useSendChatMessage({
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
    });

  const liveNodes: ChatTraceNode[] = buildLiveTraceNodes({
    activeTool,
    feedCount,
    livePhase,
    selectedPostsCount: selectedPosts.length,
    modelLabel: activeModelMeta.label,
    selectedModel,
    thinkingLabel: THINKING_META[selectedThinking].label,
  });

  const activeSessionMeta = sessions.find((s) => s.id === activeSessionId);
  const lastMessage = messages[messages.length - 1];
  const pendingQuestionsMessage =
    lastMessage &&
    lastMessage.role === "assistant" &&
    Array.isArray(lastMessage.questions) &&
    lastMessage.questions.length > 0 &&
    !lastMessage.questionStatus
      ? lastMessage
      : null;
  const pendingQuestions = pendingQuestionsMessage?.questions ?? null;

  const sessionSidebarContent = (
    <ChatSessionSidebar
      sessions={sessions}
      activeSessionId={activeSessionId}
      loadingSessions={loadingSessions}
      confirmDeleteId={confirmDeleteId}
      compacting={compacting}
      messageCount={messages.length}
      tokenEstimate={activeSessionMeta?.tokenEstimate ?? 0}
      onClose={() => {
        setSidebarOpen(false);
        setMobileSessionsOpen(false);
      }}
      onNewSession={handleNewSession}
      onSelectSession={(id) => {
        setMobileSessionsOpen(false);
        void loadSessionDetail(id);
      }}
      onRenameSession={handleRenameSession}
      onConfirmDelete={setConfirmDeleteId}
      onDeleteSession={handleDeleteSession}
      onCompactNow={() => void handleCompactNow()}
      onExportSession={handleExportSession}
    />
  );

  const composer = (
    <ChatComposer
      input={input}
      isEmpty={isEmpty}
      loading={loading}
      typingMsgId={streamingMsgId}
      canSend={canSend}
      activeTool={activeTool}
      selectedToolId={selectedToolId}
      selectedSkillIds={selectedSkillIds}
      selectedModel={selectedModel}
      selectedThinking={selectedThinking}
      activeModelMeta={activeModelMeta}
      availableThinkingLevels={availableThinkingLevels}
      selectedPosts={selectedPosts}
      activeProjectId={activeProjectId}
      pendingAttachments={pendingAttachments}
      uploadNotice={uploadNotice}
      postPickerOpen={postPickerOpen}
      skillMenuOpen={skillMenuOpen}
      toolMenuOpen={toolMenuOpen}
      modelMenuOpen={modelMenuOpen}
      textareaRef={textareaRef}
      fileInputRef={fileInputRef}
      skillMenuRef={skillMenuRef}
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
      onSetSkillMenuOpen={setSkillMenuOpen}
      onSetToolMenuOpen={setToolMenuOpen}
      onSetModelMenuOpen={setModelMenuOpen}
      onToggleSkill={(sid) =>
        setSelectedSkillIds((prev) =>
          prev.includes(sid) ? prev.filter((x) => x !== sid) : [...prev, sid].slice(0, 3),
        )
      }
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
      onSelectProject={(proj) => {
        const nextId = proj ? proj.id : null;
        const targetSession = activeSessionIdRef.current;
        setActiveProjectId(nextId);
        if (targetSession) {
          void fetch(`/api/ai/sessions/${encodeURIComponent(targetSession)}`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ activeProjectId: nextId }),
          })
            .then((r) => {
              if (r.ok && activeSessionIdRef.current === targetSession) {
                setSessions((prev) =>
                  prev.map((s) =>
                    s.id === targetSession ? { ...s, activeProjectId: nextId } : s,
                  ),
                );
              }
            })
            .catch(() => {
              // Transient PATCH failure; next chat send also persists activeProjectId
            });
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
      className="relative flex h-full min-h-0 flex-1 overflow-hidden bg-[#FCFBF9] text-[#141414]"
    >
      {/* ── Portalized Local MCP Drawer so parent overflow/transform never clips rounded shell ── */}
      <LocalMcpDrawer
        open={mcpDrawerOpen}
        onClose={() => setMcpDrawerOpen(false)}
        onSummaryChange={setMcpSummary}
      />
      {isDraggingFiles && typeof document !== "undefined"
        ? createPortal(
            <div className="ai-backdrop-in pointer-events-none fixed inset-0 z-40 flex items-center justify-center bg-[#F2EFEA] p-6">
              <div className="flex flex-col items-center gap-2 rounded-3xl border-2 border-dashed border-[#BE2930] bg-white px-10 py-8 text-center shadow-2xl">
                <Paperclip className="h-7 w-7 text-[#BE2930]" />
                <p className="text-sm font-bold text-[#141414]">Lepaskan berkas di sini</p>
                <p className="text-xs text-[#5C5752]">Gambar, PDF, TXT, CSV, JSON, atau dokumen Office (maks 10 MB)</p>
              </div>
            </div>,
            document.body,
          )
        : null}

      {/* Image lightbox */}
      {lightboxImage && typeof document !== "undefined"
        ? createPortal(
            <div
              role="dialog"
              aria-modal="true"
              aria-label={`Pratinjau ${lightboxImage.name}`}
              onClick={() => setLightboxImage(null)}
              className="ai-backdrop-in fixed inset-0 z-50 flex items-center justify-center bg-[#141414]/65 p-4"
            >
              <div
                onClick={(e) => e.stopPropagation()}
                className="ai-msg-in relative flex max-h-[88vh] max-w-[92vw] flex-col overflow-hidden rounded-[24px] border border-[#EAE6E0] bg-white shadow-2xl"
              >
                <div className="flex w-0 min-w-full items-center justify-between gap-3 border-b border-[#EAE6E0] px-4 py-2.5">
                  <p className="min-w-0 flex-1 truncate text-xs font-semibold text-[#141414]">{lightboxImage.name}</p>
                  <button
                    type="button"
                    onClick={() => setLightboxImage(null)}
                    aria-label="Tutup pratinjau"
                    className="ai-btn-press inline-flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-lg text-[#5C5752] hover:bg-[#F7F5F2] hover:text-[#141414]"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
                <div className="flex items-center justify-center bg-[#F7F5F2]">
                  <img
                    src={lightboxImage.url}
                    alt={lightboxImage.name}
                    className="mx-auto block max-h-[78vh] max-w-[90vw] object-contain"
                  />
                </div>
              </div>
            </div>,
            document.body,
          )
        : null}
      {/* Desktop Left Sessions Sidebar */}
      <aside
        aria-hidden={!sidebarOpen}
        className={`ai-sidebar-panel hidden h-full shrink-0 overflow-hidden border-r border-[#EAE6E0] md:block ${
          sidebarOpen ? "w-[236px] opacity-100" : "w-0 border-r-transparent opacity-0 pointer-events-none"
        }`}
      >
        <div className="h-full w-[236px]">{sessionSidebarContent}</div>
      </aside>

      {/* Mobile Sessions Drawer */}
      {mobileSessionsOpen && typeof document !== "undefined"
        ? createPortal(
            <div className="fixed inset-0 z-50 flex md:hidden">
              <div
                className="ai-backdrop-in fixed inset-0 bg-[#141414]/50"
                onClick={() => setMobileSessionsOpen(false)}
              />
              <div className="ai-drawer-in relative z-10 h-full w-[264px] overflow-hidden rounded-r-[24px] border-r border-[#EAE6E0] bg-white shadow-xl">
                {sessionSidebarContent}
              </div>
            </div>,
            document.body,
          )
        : null}

      {/* Main Chat Pane */}
      <div className="flex min-w-0 flex-1 flex-col overflow-hidden bg-[#FCFBF9]">
        {/* Minimal Console Header */}
        <div className="flex h-12 shrink-0 items-center justify-between gap-2 border-b border-[#EAE6E0] bg-white px-3 sm:h-14 sm:px-5 [@media(max-height:520px)]:h-11">
          <div className="flex min-w-0 items-center gap-2 text-xs">
            {onOpenMobileMenu ? (
              <button
                type="button"
                onClick={onOpenMobileMenu}
                aria-label="Buka menu navigasi"
                className="ai-btn-press inline-flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-xl border border-[#EAE6E0] bg-[#F7F5F2] text-[#141414] hover:border-[#BE2930]/40 lg:hidden"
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
                className="ai-btn-press ai-icon-pop hidden h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-lg border border-[#EAE6E0] bg-[#F7F5F2] text-[#5C5752] hover:border-[#BE2930]/40 hover:text-[#141414] md:inline-flex"
              >
                <PanelLeftOpen className="h-4 w-4" />
              </button>
            ) : null}

            {/* Mobile open sessions drawer */}
            <button
              type="button"
              onClick={() => setMobileSessionsOpen(true)}
              aria-label="Buka riwayat percakapan"
              className="ai-btn-press inline-flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-xl border border-[#EAE6E0] bg-[#F7F5F2] text-[#141414] hover:border-[#BE2930]/40 md:hidden"
            >
              <PanelLeftOpen className="h-4 w-4" />
            </button>

            <h1 className="truncate text-sm font-semibold text-[#141414]">
              Asisten Surabaya Studio
            </h1>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              onClick={() => setMcpDrawerOpen(true)}
              title="Buka Local MCP Hub"
              aria-label="Buka Local MCP Hub"
              className={`ai-btn-press inline-flex h-8 shrink-0 cursor-pointer items-center gap-1.5 rounded-full border px-2.5 text-[11px] font-medium transition-colors ${
                mcpSummary.pendingApprovals > 0
                  ? "border-[#F6BA42] bg-[#FFF8E6] text-[#7A5200]"
                  : mcpSummary.onlineCount > 0
                    ? "border-[#6DA06F]/50 bg-[#F2F8F2] text-[#2E5F30]"
                    : "border-[#EAE6E0] bg-[#F7F5F2] text-[#5C5752] hover:border-[#BE2930]/45 hover:text-[#141414]"
              }`}
            >
              <span
                className={`h-2 w-2 rounded-full ${
                  mcpSummary.pendingApprovals > 0
                    ? "bg-[#F6BA42] animate-pulse"
                    : mcpSummary.onlineCount > 0
                      ? "bg-[#6DA06F]"
                      : "bg-[#B8B1A8]"
                }`}
              />
              <span>
                {mcpSummary.pendingApprovals > 0
                  ? `Setujui (${mcpSummary.pendingApprovals})`
                  : mcpSummary.onlineCount > 0
                    ? `MCP · ${mcpSummary.serverCount}`
                    : "MCP"}
              </span>
            </button>

            <button
              type="button"
              onClick={handleNewSession}
              title="Obrolan baru"
              aria-label="Mulai obrolan baru"
              className={`ai-btn-press ai-icon-pop inline-flex h-8 shrink-0 cursor-pointer items-center gap-1.5 rounded-full border border-[#EAE6E0] bg-[#F7F5F2] px-2.5 text-[11px] font-medium text-[#141414] hover:border-[#BE2930]/45 hover:bg-white ${
                sidebarOpen ? "md:hidden" : ""
              }`}
            >
              <MessageSquarePlus className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Baru</span>
            </button>
          </div>
        </div>

        {isEmpty ? (
          <div className="ai-hero-in flex flex-1 flex-col items-center justify-center px-4 pb-24 pt-6 sm:px-8 lg:pb-10">
            <div className="mb-6 max-w-[520px] text-center">
              <h2
                className="ai-hero-in text-balance text-2xl font-bold tracking-tight text-[#141414] sm:text-[28px]"
                style={{ animationDelay: "40ms" }}
              >
                Mau analisis atau susun apa hari ini?
              </h2>
              <p
                className="ai-hero-in mt-1.5 text-xs leading-relaxed text-[#5C5752] sm:text-[13px]"
                style={{ animationDelay: "110ms" }}
              >
                Tanya tren unggahan @surabaya, pakai koleksi tersimpan, atau susun brief 5 slide.
              </p>
            </div>
            <div className="ai-hero-in w-full" style={{ animationDelay: "160ms" }}>
              {composer}
            </div>
          </div>
        ) : (
          <>
            {/* Conversation Stream — centered while working/streaming/no-sources; expands per-response on finish */}
            <ChatConversationStream
              messages={messages}
              compactSummary={compactSummary}
              loading={loading}
              streamingMsgId={streamingMsgId}
              streamStore={streamStore}
              followUpPool={followUpPool}
              livePhase={livePhase}
              liveNodes={liveNodes}
              scrollRef={scrollRef}
              streamContentRef={streamContentRef}
              endRef={endRef}
              showJumpBottom={showJumpBottom}
              onScroll={handleStreamScroll}
              onJumpBottom={jumpToBottom}
              onOpenImage={setLightboxImage}
              onExecuteAction={onExecuteAction}
              onSendMessage={handleQuickSend}
              onRegenerateLast={handleRegenerateLast}
              onEditAndResend={handleEditAndResend}
              onVisibleSourcesChange={setAlignComposerLeft}
            />

            {/* Bottom Composer — exact scrollbar-gutter & padding match with stream */}
            <div className="ai-dock-in ai-dark-scroll shrink-0 overflow-y-auto [scrollbar-gutter:stable] px-4 pb-20 pt-1.5 sm:px-10 lg:pb-5 [@media(max-height:520px)]:px-3 [@media(max-height:520px)]:pb-16 [@media(max-height:520px)]:pt-1">
              <div
                className={`mx-auto w-full ${
                  alignComposerLeft ? "max-w-[740px] xl:max-w-[1096px]" : "max-w-[740px]"
                }`}
              >
                <div
                  className={`w-full min-w-0 ${
                    alignComposerLeft ? "xl:max-w-[calc(100%-356px)]" : "mx-auto max-w-[740px]"
                  }`}
                >
                  {pendingQuestions && pendingQuestionsMessage ? (
                    <QuestionPopupCard
                      questions={pendingQuestions}
                      disabled={loading || Boolean(streamingMsgId)}
                      onSubmit={(answers, formatted) =>
                        void sendMessage(formatted, undefined, {
                          questionReply: {
                            messageId: pendingQuestionsMessage.id,
                            answers,
                          },
                        })
                      }
                      onSkip={() =>
                        void sendMessage("Skip tanya, langsung pakai asumsi terbaikmu.", undefined, {
                          questionReply: {
                            messageId: pendingQuestionsMessage.id,
                            skipped: true,
                            answers: [],
                          },
                        })
                      }
                    />
                  ) : null}
                  {composer}
                </div>
              </div>
            </div>
          </>
        )}
      </div>
    </section>
  );
}

