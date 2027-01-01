"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { exportChatSessionMarkdown } from "./chat-stream-utils";
import type { ModelOption } from "./chat-config";
import type {
  ArchivePost,
  ChatMessage,
  ChatSessionDetail,
  ChatSessionSummary,
} from "@/types/studio";

export interface UseChatSessionsOpts {
  abortRef: React.MutableRefObject<AbortController | null>;
  flushStreamBuffer: () => void;
  autoFollowRef: React.MutableRefObject<boolean>;
  textareaRef: React.RefObject<HTMLTextAreaElement | null>;
  messages: ChatMessage[];
  setMessages: React.Dispatch<React.SetStateAction<ChatMessage[]>>;
  setLoading: React.Dispatch<React.SetStateAction<boolean>>;
  setStreamingMsgId: React.Dispatch<React.SetStateAction<string | null>>;
  setAlignComposerLeft: React.Dispatch<React.SetStateAction<boolean>>;
  setShowJumpBottom: React.Dispatch<React.SetStateAction<boolean>>;
  setFollowUpPool: React.Dispatch<React.SetStateAction<Array<{ text: string; tool?: import("./chat-config").ToolId }>>>;
  setPendingAttachments: React.Dispatch<React.SetStateAction<import("./chat-config").PendingAttachment[]>>;
  clearPendingPreviews: (items: import("./chat-config").PendingAttachment[]) => void;
  setSelectedPosts: React.Dispatch<React.SetStateAction<ArchivePost[]>>;
  setPostPickerOpen: React.Dispatch<React.SetStateAction<boolean>>;
  setActiveProjectId: React.Dispatch<React.SetStateAction<string | null>>;
  setUploadNotice: React.Dispatch<React.SetStateAction<string>>;
  setMobileSessionsOpen: React.Dispatch<React.SetStateAction<boolean>>;
  setToolMenuOpen: React.Dispatch<React.SetStateAction<boolean>>;
  setModelMenuOpen: React.Dispatch<React.SetStateAction<boolean>>;
  setSelectedModel: React.Dispatch<React.SetStateAction<ModelOption>>;
}

export function useChatSessions(opts: UseChatSessionsOpts) {
  const {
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
  } = opts;

  const [sessions, setSessions] = useState<ChatSessionSummary[]>([]);
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);
  const [loadingSessions, setLoadingSessions] = useState(true);
  const [compactSummary, setCompactSummary] = useState("");
  const [compacting, setCompacting] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const loadSeqRef = useRef(0);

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

  const handleNewSession = () => {
    loadSeqRef.current += 1;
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
    loadSeqRef.current += 1;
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
      if (!res.ok) return;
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

  return {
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
  };
}
