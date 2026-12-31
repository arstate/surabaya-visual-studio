"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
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
import { ChatConversationStream, type StreamTextStore } from "./ai-chat/ChatConversationStream";
import { ChatComposer } from "./ai-chat/ChatComposer";
import { LocalMcpDrawer } from "./ai-chat/LocalMcpDrawer";
import { useChatAttachments } from "./ai-chat/useChatAttachments";
import {
  buildLiveTraceNodes,
  buildReferencedPostHints,
  consumeSseChatStream,
  exportChatSessionMarkdown,
  referencedPostsToArchive,
} from "./ai-chat/chat-stream-utils";
import type {
  ArchivePost,
  ChatAttachment,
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
  const [sessions, setSessions] = useState<ChatSessionSummary[]>([]);
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);
  const [sidebarOpen, setSidebarOpen] = useState(false);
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
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [alignComposerLeft, setAlignComposerLeft] = useState(false);
  const [mcpDrawerOpen, setMcpDrawerOpen] = useState(false);
  const [mcpSummary, setMcpSummary] = useState({ onlineCount: 0, serverCount: 0, pendingApprovals: 0 });

  const skillMenuRef = useRef<HTMLDivElement>(null);
  const toolMenuRef = useRef<HTMLDivElement>(null);
  const modelMenuRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const abortRef = useRef<AbortController | null>(null);
  const loadSeqRef = useRef(0);
  const scrollRef = useRef<HTMLDivElement>(null);
  const streamContentRef = useRef<HTMLDivElement>(null);
  const autoFollowRef = useRef(true);
  const endRef = useRef<HTMLDivElement>(null);
  const streamPendingTextRef = useRef("");
  const streamVisibleTextRef = useRef("");
  const streamListenersRef = useRef<Set<() => void>>(new Set());
  const streamTimerRef = useRef<number | null>(null);
  const followRafRef = useRef<number | null>(null);
  const isStreamingRef = useRef(false);
    const programmaticScrollRef = useRef(false);
  const streamPendingWordWaitRef = useRef(0);

  const streamStore = useMemo<StreamTextStore>(
    () => ({
      get: () => streamVisibleTextRef.current,
      subscribe: (listener) => {
        streamListenersRef.current.add(listener);
        return () => {
          streamListenersRef.current.delete(listener);
        };
      },
    }),
    [],
  );

  const notifyStreamListeners = useCallback(() => {
    for (const listener of streamListenersRef.current) listener();
  }, []);

  const activeTool = CHAT_TOOLS.find((t) => t.id === selectedToolId);
  const activeModelMeta =
    MODEL_OPTIONS.find((m) => m.id === selectedModel) ?? MODEL_OPTIONS[0];
  const availableThinkingLevels: ThinkingLevel[] =
    selectedModel === "auto"
      ? ALL_AUTO_LEVELS
      : modelCapsMap[selectedModel] ?? DEFAULT_MODEL_CAPS[selectedModel];
  const isEmpty = messages.length === 0 && !loading;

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

  const loadSessionDetail = useCallback(async (id: string) => {
    const seq = ++loadSeqRef.current;
    // Abort any in-flight stream from a previous session so callbacks cannot bleed across sessions
    if (abortRef.current) {
      abortRef.current.abort();
      abortRef.current = null;
    }
    flushStreamBuffer();
    setLoading(false);
    setStreamingMsgId(null);
    try {
      const res = await fetch(`/api/ai/sessions/${encodeURIComponent(id)}`, {
        cache: "no-store",
      });
      if (!res.ok || seq !== loadSeqRef.current) return;
      const data = (await res.json()) as { ok: boolean; session?: ChatSessionDetail };
      if (!data.ok || !data.session || seq !== loadSeqRef.current) return;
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
      setStreamingMsgId(null);
      setSelectedPosts([]);
      setPostPickerOpen(false);
      setActiveProjectId(data.session.activeProjectId ?? null);
      autoFollowRef.current = true;
      setShowJumpBottom(false);
      setCompactSummary(data.session.compactSummary || "");
      setFollowUpPool([]);
      if (
        data.session.model === "auto" ||
        data.session.model === "gemini-4-hydrogen" ||
        data.session.model === "gemini-helium" ||
        data.session.model === "gemini-3.8-flash" ||
        data.session.model === "gemini-3.5-flash-lite"
      ) {
        setSelectedModel(data.session.model);
      } else {
        setSelectedModel("auto");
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

  // Scroll follower uses continuous exponential smoothing (time-scaled lerp) with sub-pixel
  // accumulation so auto-scroll glides smoothly instead of jumping per ResizeObserver tick.
  const scrollPosRef = useRef<number | null>(null);
  const lastScrollTsRef = useRef<number>(0);

  const scheduleScrollToBottom = useCallback(() => {
    if (!autoFollowRef.current || followRafRef.current !== null) return;
    lastScrollTsRef.current = performance.now();
    const tick = (now: number) => {
      followRafRef.current = null;
      const el = scrollRef.current;
      if (!el || !autoFollowRef.current) {
        scrollPosRef.current = null;
        return;
      }
      const target = Math.max(0, el.scrollHeight - el.clientHeight);
      const current = scrollPosRef.current !== null ? scrollPosRef.current : el.scrollTop;
      const diff = target - current;
      if (diff <= 0.5) {
        if (Math.abs(target - el.scrollTop) > 0.25) {
          programmaticScrollRef.current = true;
          el.scrollTop = target;
        }
        scrollPosRef.current = null;
        return;
      }
      const dt = Math.min(48, Math.max(8, now - lastScrollTsRef.current));
      lastScrollTsRef.current = now;
      // Exponential ease toward bottom: smooth on 60Hz/120Hz, fast catch-up on large jumps.
      const k = diff > 320 ? 0.018 : diff > 120 ? 0.011 : 0.0075;
      const alpha = 1 - Math.exp(-k * dt);
      const next = Math.min(target, current + diff * alpha);
      scrollPosRef.current = next;
      programmaticScrollRef.current = true;
      el.scrollTop = next;
      followRafRef.current = window.requestAnimationFrame(tick);
    };
    followRafRef.current = window.requestAnimationFrame(tick);
  }, []);

  const resetStreamBuffer = useCallback(() => {
    if (streamTimerRef.current !== null) {
      window.clearTimeout(streamTimerRef.current);
      streamTimerRef.current = null;
    }
    streamPendingTextRef.current = "";
    streamVisibleTextRef.current = "";
    streamPendingWordWaitRef.current = 0;
    scrollPosRef.current = null;
    notifyStreamListeners();
  }, [notifyStreamListeners]);

  const drainStreamBuffer = useCallback((): string => {
    if (streamTimerRef.current !== null) {
      window.clearTimeout(streamTimerRef.current);
      streamTimerRef.current = null;
    }
    const full = streamVisibleTextRef.current + streamPendingTextRef.current;
    streamPendingTextRef.current = "";
    streamVisibleTextRef.current = full;
    return full;
  }, []);

  const flushStreamBuffer = useCallback(() => {
    if (streamTimerRef.current !== null) {
      window.clearTimeout(streamTimerRef.current);
      streamTimerRef.current = null;
    }
    const rem = streamPendingTextRef.current;
    streamPendingTextRef.current = "";
    if (rem) {
      streamVisibleTextRef.current += rem;
      notifyStreamListeners();
      scheduleScrollToBottom();
    }
  }, [notifyStreamListeners, scheduleScrollToBottom]);

  // Word-by-word batched streaming commit — emits complete words (never splits mid-word)
  // so text glides cleanly with zero word-wrap jumping or container stutter.
  const pumpStreamBuffer = useCallback(() => {
    streamTimerRef.current = null;
    const pending = streamPendingTextRef.current;
    if (!pending) return;

    const len = pending.length;
    let takeLen = 0;

    if (len > 260) {
      // Catch up fast on large bursts while still snapping to a word boundary.
      const ws = pending.indexOf(" ", Math.ceil(len * 0.22));
      takeLen = ws !== -1 ? ws + 1 : len;
    } else if (len > 110) {
      // Emit 2-3 whole words when buffer grows.
      const re = /\S+\s+/g;
      let count = 0;
      let match: RegExpExecArray | null;
      while ((match = re.exec(pending)) !== null && count < 3) {
        takeLen = match.index + match[0].length;
        count += 1;
      }
    } else {
      // Emit exactly 1 complete word + trailing whitespace when available.
      const wordMatch = /^(\s*\S+\s+)/.exec(pending);
      if (wordMatch) {
        takeLen = wordMatch[1].length;
        streamPendingWordWaitRef.current = 0;
      } else {
        // Hold partial word briefly if more SSE bytes are still arriving; otherwise flush on newline/idle.
        const nl = pending.indexOf("\n");
        if (nl !== -1) {
          takeLen = nl + 1;
          streamPendingWordWaitRef.current = 0;
        } else if (streamPendingWordWaitRef.current < 2) {
          streamPendingWordWaitRef.current += 1;
          streamTimerRef.current = window.setTimeout(pumpStreamBuffer, 55);
          return;
        } else {
          takeLen = len;
          streamPendingWordWaitRef.current = 0;
        }
      }
    }

    if (takeLen <= 0) takeLen = len;

    const take = pending.slice(0, takeLen);
    streamPendingTextRef.current = pending.slice(takeLen);
    streamVisibleTextRef.current += take;
    notifyStreamListeners();
    scheduleScrollToBottom();

    if (streamPendingTextRef.current.length > 0) {
      const nextDelay = len > 180 ? 34 : len > 80 ? 48 : 68;
      streamTimerRef.current = window.setTimeout(pumpStreamBuffer, nextDelay);
    }
  }, [notifyStreamListeners, scheduleScrollToBottom]);

  const handleStreamScroll = useCallback(() => {
    const el = scrollRef.current;
    if (!el) return;
    // Ignore programmatic scroll ticks emitted by our rAF follower so it doesn't falsely disable auto-follow.
    if (programmaticScrollRef.current) {
      programmaticScrollRef.current = false;
      return;
    }
    scrollPosRef.current = null;
    const distance = el.scrollHeight - el.scrollTop - el.clientHeight;
    const nearBottom = distance < (isStreamingRef.current ? 160 : 72);
    autoFollowRef.current = nearBottom;
    setShowJumpBottom(!nearBottom);
  }, []);

  const jumpToBottom = useCallback(() => {
    autoFollowRef.current = true;
    scrollPosRef.current = null;
    setShowJumpBottom(false);
    scheduleScrollToBottom();
  }, [scheduleScrollToBottom]);

  // Pause auto-follow immediately when the user wheels/touches upward during streaming.
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      if (e.deltaY < -2) {
        autoFollowRef.current = false;
        scrollPosRef.current = null;
        setShowJumpBottom(true);
      } else if (e.deltaY > 2) {
        const dist = el.scrollHeight - el.scrollTop - el.clientHeight;
        if (dist < 140) {
          autoFollowRef.current = true;
          scrollPosRef.current = null;
          setShowJumpBottom(false);
        }
      }
    };
    let lastTouchY: number | null = null;
    const onTouchStart = (e: TouchEvent) => {
      lastTouchY = e.touches[0]?.clientY ?? null;
    };
    const onTouchMove = (e: TouchEvent) => {
      const y = e.touches[0]?.clientY;
      if (lastTouchY !== null && y !== undefined && y - lastTouchY > 6) {
        autoFollowRef.current = false;
        scrollPosRef.current = null;
        setShowJumpBottom(true);
      }
      if (y !== undefined) lastTouchY = y;
    };
    el.addEventListener("wheel", onWheel, { passive: true });
    el.addEventListener("touchstart", onTouchStart, { passive: true });
    el.addEventListener("touchmove", onTouchMove, { passive: true });
    return () => {
      el.removeEventListener("wheel", onWheel);
      el.removeEventListener("touchstart", onTouchStart);
      el.removeEventListener("touchmove", onTouchMove);
    };
  }, [isEmpty]);

  // Event-driven auto-scroll via ResizeObserver on stream content — zero 60fps idle polling loop.
  useEffect(() => {
    isStreamingRef.current = Boolean(streamingMsgId) || loading;
    if (isEmpty) return;
    const contentEl = streamContentRef.current;
    if (!contentEl) return;

    const ro = new ResizeObserver(() => {
      if (autoFollowRef.current) scheduleScrollToBottom();
    });
    ro.observe(contentEl);
    if (autoFollowRef.current && isStreamingRef.current) {
      scheduleScrollToBottom();
    }
    return () => {
      ro.disconnect();
    };
  }, [streamingMsgId, loading, isEmpty, scheduleScrollToBottom]);

  // Reset autoFollow when user sends a new message so it always follows from the very first frame.
  useEffect(() => {
    if (loading) {
      autoFollowRef.current = true;
      scrollPosRef.current = null;
      setShowJumpBottom(false);
    }
  }, [loading]);

  // Smooth one-shot scroll when a new user turn starts or finishes (non-streaming changes).
  useEffect(() => {
    if (!isEmpty && !streamingMsgId && autoFollowRef.current) {
      const id = window.requestAnimationFrame(() => {
        const el = scrollRef.current;
        if (!el) return;
        const target = Math.max(0, el.scrollHeight - el.clientHeight);
        if (target - el.scrollTop > 4) {
          el.scrollTo({ top: target, behavior: "smooth" });
        }
      });
      return () => window.cancelAnimationFrame(id);
    }
  }, [messages.length, loading, isEmpty, streamingMsgId]);

  useEffect(() => {
    return () => {
      if (streamTimerRef.current !== null) window.clearTimeout(streamTimerRef.current);
      if (followRafRef.current !== null) window.cancelAnimationFrame(followRafRef.current);
    };
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (lightboxImage) {
          setLightboxImage(null);
          return;
        }
        if (mobileSessionsOpen) setMobileSessionsOpen(false);
        if (skillMenuOpen) setSkillMenuOpen(false);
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

  const handleNewSession = () => {
    abortRef.current?.abort();
    abortRef.current = null;
    flushStreamBuffer();
    setLoading(false);
    setStreamingMsgId(null);
    setAlignComposerLeft(false);
    setActiveSessionId(null);
    setMessages([]);
    autoFollowRef.current = true;
    setShowJumpBottom(false);
    setCompactSummary("");
    setFollowUpPool([]);
    setPendingAttachments((prev) => {
      clearPendingPreviews(prev);
      return [];
    });
    setSelectedPosts([]);
    setPostPickerOpen(false);
    setActiveProjectId(null);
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

  const handleDeleteSession = async (id: string): Promise<boolean> => {
    try {
      const res = await fetch(`/api/ai/sessions/${encodeURIComponent(id)}`, {
        method: "DELETE",
      });
      if (!res.ok) return false;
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
      return true;
    } catch {
      return false;
    }
  };

  const handleRenameSession = async (id: string, title: string): Promise<boolean> => {
    try {
      const res = await fetch(`/api/ai/sessions/${encodeURIComponent(id)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title }),
      });
      if (!res.ok) return false;
      setSessions((prev) => prev.map((s) => (s.id === id ? { ...s, title } : s)));
      return true;
    } catch {
      return false;
    }
  };

  const handleExportSession = () => {
    exportChatSessionMarkdown(
      messages,
      sessions.find((s) => s.id === activeSessionId),
    );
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
    if (!loading && !streamingMsgId) {
      textareaRef.current?.focus();
      return;
    }
    abortRef.current?.abort();
    abortRef.current = null;
    flushStreamBuffer();
    setLoading(false);
    setStreamingMsgId(null);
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

  const sendMessage = async (
    textRaw?: string,
    toolOverride?: ToolId | null,
    opts?: {
      replaceFromMessageId?: string;
      overridePosts?: ArchivePost[];
      overrideAttachments?: ChatAttachment[];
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
      createdAt: new Date().toISOString(),
    };

    if (opts?.replaceFromMessageId) {
      const idx = messages.findIndex((m) => m.id === opts.replaceFromMessageId);
      setMessages(idx >= 0 ? [...messages.slice(0, idx), userMsg] : [...messages, userMsg]);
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
              save_reference: "Menyimpan ke koleksi",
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
                      ev.toolName === "generate_storyboard_frame") &&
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
                    id: `switch-${Date.now()}`,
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
                t.id.startsWith("tool-frm-")),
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
        const targetSession = activeSessionId;
        setActiveProjectId(nextId);
        if (targetSession) {
          void fetch(`/api/ai/sessions/${encodeURIComponent(targetSession)}`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ activeProjectId: nextId }),
          })
            .then((r) => {
              if (r.ok && activeSessionId === targetSession) {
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
      {isDraggingFiles ? (
        <div className="ai-backdrop-in pointer-events-none fixed inset-0 z-40 flex items-center justify-center bg-[#F2EFEA] p-6">
          <div className="flex flex-col items-center gap-2 rounded-3xl border-2 border-dashed border-[#BE2930] bg-white px-10 py-8 text-center shadow-2xl">
            <Paperclip className="h-7 w-7 text-[#BE2930]" />
            <p className="text-sm font-bold text-[#141414]">Lepaskan berkas di sini</p>
            <p className="text-xs text-[#5C5752]">Gambar, PDF, TXT, CSV, JSON, atau dokumen Office (maks 10 MB)</p>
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
          className="ai-backdrop-in fixed inset-0 z-50 flex items-center justify-center bg-[#141414]/65 p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="ai-msg-in relative max-h-[88vh] max-w-[92vw] overflow-hidden rounded-[24px] border border-[#EAE6E0] bg-white shadow-2xl"
          >
            <div className="flex items-center justify-between gap-3 border-b border-[#EAE6E0] px-4 py-2.5">
              <p className="truncate text-xs font-semibold text-[#141414]">{lightboxImage.name}</p>
              <button
                type="button"
                onClick={() => setLightboxImage(null)}
                aria-label="Tutup pratinjau"
                className="ai-btn-press inline-flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-lg text-[#5C5752] hover:bg-[#F7F5F2] hover:text-[#141414]"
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
        className={`ai-sidebar-panel hidden h-full shrink-0 overflow-hidden border-r border-[#EAE6E0] md:block ${
          sidebarOpen ? "w-[236px] opacity-100" : "w-0 border-r-transparent opacity-0 pointer-events-none"
        }`}
      >
        <div className="h-full w-[236px]">{sessionSidebarContent}</div>
      </aside>

      {/* Mobile Sessions Drawer */}
      {mobileSessionsOpen ? (
        <div className="fixed inset-0 z-50 flex md:hidden">
          <div
            className="ai-backdrop-in fixed inset-0 bg-[#141414]/50"
            onClick={() => setMobileSessionsOpen(false)}
          />
          <div className="ai-drawer-in relative z-10 h-full w-[264px] overflow-hidden rounded-r-[24px] border-r border-[#EAE6E0] bg-white shadow-xl">
            {sessionSidebarContent}
          </div>
        </div>
      ) : null}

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
