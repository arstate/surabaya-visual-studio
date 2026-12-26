"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  ArrowRight,
  BarChart3,
  Check,
  ChevronDown,
  Compass,
  CornerDownLeft,
  FileSpreadsheet,
  FileText,
  LayoutGrid,
  Lightbulb,
  Loader2,
  Menu,
  MessageSquarePlus,
  Minimize2,
  PanelLeftClose,
  PanelLeftOpen,
  Paperclip,
  RefreshCw,
  Settings2,
  Trash2,
  X,
} from "lucide-react";
import { AiThinkingTrace } from "@/components/ui/AiThinkingTrace";
import { AiMessageMarkdown } from "@/components/ui/AiMessageMarkdown";
import { PostPickerPopover } from "@/components/ui/PostPickerPopover";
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

type ToolId = "feed" | "brief" | "idea" | "sync" | "ui";
type ModelOption = "auto" | "gemini-4-hydrogen" | "gemini-helium" | "offline";
type ThinkingLevel = "minimal" | "low" | "medium" | "high" | "extra_high";

interface ModelCapInfo {
  id: "gemini-4-hydrogen" | "gemini-helium";
  name: string;
  thinkingLevels: ThinkingLevel[];
  defaultThinking: ThinkingLevel;
}

const THINKING_META: Record<ThinkingLevel, { label: string; short: string }> = {
  minimal: { label: "Minimal", short: "Min" },
  low: { label: "Rendah", short: "Low" },
  medium: { label: "Sedang", short: "Med" },
  high: { label: "Tinggi", short: "High" },
  extra_high: { label: "Ekstra Tinggi", short: "XHigh" },
};

const DEFAULT_MODEL_CAPS: Record<"gemini-4-hydrogen" | "gemini-helium", ThinkingLevel[]> = {
  "gemini-4-hydrogen": ["low", "medium", "high", "extra_high"],
  "gemini-helium": ["minimal", "low", "medium", "high", "extra_high"],
};

const ALL_AUTO_LEVELS: ThinkingLevel[] = ["minimal", "low", "medium", "high", "extra_high"];

interface ChatToolDef {
  id: ToolId;
  label: string;
  hint: string;
  placeholder: string;
  color: string;
  icon: typeof BarChart3;
}

const CHAT_TOOLS: ChatToolDef[] = [
  {
    id: "feed",
    label: "Analisis Feed",
    hint: "Baca ringkasan & unggahan teratas",
    placeholder: "Tanyakan tren, jam terbaik, atau format pemenang...",
    color: "#6DA06F",
    icon: BarChart3,
  },
  {
    id: "brief",
    label: "Buat Brief",
    hint: "Buat proyek & brief dokumen baru",
    placeholder: "Tempel topik atau ringkasan rilis pers OPD...",
    color: "#F6BA42",
    icon: FileText,
  },
  {
    id: "idea",
    label: "Uji Ide",
    hint: "Skor kelayakan, hook & netralitas ASN",
    placeholder: "Tulis ide konten yang mau diuji...",
    color: "#EF844F",
    icon: Lightbulb,
  },
  {
    id: "sync",
    label: "Perbarui Feed",
    hint: "Muat ulang data @surabaya terbaru",
    placeholder: "Minta pembaruan data feed terbaru atau bulan tertentu...",
    color: "#BE2930",
    icon: RefreshCw,
  },
  {
    id: "ui",
    label: "Navigasi",
    hint: "Pindah halaman atau buka pengaturan",
    placeholder: "Contoh: buka Proyek atau Pengaturan...",
    color: "#B6E9D2",
    icon: Compass,
  },
];

const MODEL_OPTIONS: Array<{ id: ModelOption; label: string; short: string }> = [
  { id: "auto", label: "Otomatis", short: "Otomatis" },
  { id: "gemini-4-hydrogen", label: "Gemini 4 Hydrogen", short: "Hydrogen" },
  { id: "gemini-helium", label: "Gemini Helium", short: "Helium" },
  { id: "offline", label: "Aturan Dasar", short: "Dasar" },
];

const QUICK_PROMPTS: Array<{ text: string; tool?: ToolId }> = [
  { text: "Cek performa feed", tool: "feed" },
  { text: "Berita Surabaya terbaru" },
  { text: "Buat brief lalin", tool: "brief" },
  { text: "Hari terbaik posting?", tool: "feed" },
];

function getFollowUpSuggestions(
  lastUser: string,
  lastAssistant: string,
  lastTool?: string,
): Array<{ text: string; tool?: ToolId }> {
  const ctx = `${lastTool ?? ""} ${lastUser} ${lastAssistant}`.toLowerCase();
  if (lastTool === "feed" || /\b(performa|feed|suka|komentar|interaksi|reel|carousel|hari|format)\b/.test(ctx)) {
    return [
      { text: "Bandingkan Reels vs Carousel", tool: "feed" },
      { text: "Susun ide dari post teratas", tool: "idea" },
      { text: "Buat brief format pemenang", tool: "brief" },
    ];
  }
  if (lastTool === "brief" || /\b(brief|slide|rilis|caption|carousel)\b/.test(ctx)) {
    return [
      { text: "Pertajam hook slide 1", tool: "brief" },
      { text: "Uji netralitas ASN draf ini", tool: "idea" },
      { text: "Buat Proyek Baru", tool: "ui" },
    ];
  }
  if (lastTool === "idea" || /\b(ide|uji|hook|skor|netral|asn)\b/.test(ctx)) {
    return [
      { text: "Jadikan brief 5 slide", tool: "brief" },
      { text: "Bandingkan dengan arsip top", tool: "feed" },
      { text: "Beri 2 alternatif hook", tool: "idea" },
    ];
  }
  if (/\b(review|acc|revisi|proyek|draf|lampiran|gambar|poster)\b/.test(ctx)) {
    return [
      { text: "Cek poin perbaikan utama", tool: "idea" },
      { text: "Buka Proyek", tool: "ui" },
      { text: "Susun caption yang cocok", tool: "brief" },
    ];
  }
  if (lastTool === "sync" || /\b(sinkron|terbaru|update)\b/.test(ctx)) {
    return [
      { text: "Ringkas unggahan terbaru", tool: "feed" },
      { text: "Hari terbaik posting?", tool: "feed" },
      { text: "Buka Performa Feed", tool: "ui" },
    ];
  }
  return [
    { text: "Cek performa feed", tool: "feed" },
    { text: "Uji ide konten baru", tool: "idea" },
    { text: "Buat brief 5 slide", tool: "brief" },
  ];
}

function formatSessionTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return new Intl.DateTimeFormat("id-ID", {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  }).format(d);
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function fileExtLabel(name: string, mime: string): string {
  const m = /\.([a-z0-9]{1,5})$/i.exec(name);
  if (m) return m[1].toUpperCase();
  if (mime.includes("pdf")) return "PDF";
  if (mime.includes("png")) return "PNG";
  if (mime.includes("jpeg") || mime.includes("jpg")) return "JPG";
  if (mime.includes("sheet") || mime.includes("csv")) return "CSV";
  return "FILE";
}

interface PendingAttachment {
  localId: string;
  name: string;
  mime: string;
  sizeBytes: number;
  kind: ChatAttachment["kind"];
  previewUrl?: string;
  uploading: boolean;
  error?: string;
  uploaded?: ChatAttachment;
}

const ACCEPTED_FILE_TYPES =
  "image/png,image/jpeg,image/webp,image/gif,.pdf,.txt,.md,.csv,.json,.docx,.xlsx,.pptx";
const MAX_ATTACHMENTS = 6;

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
  const [pendingAttachments, setPendingAttachments] = useState<PendingAttachment[]>([]);
  const [isDraggingFiles, setIsDraggingFiles] = useState(false);
  const [lightboxImage, setLightboxImage] = useState<{ url: string; name: string } | null>(null);
  const [uploadNotice, setUploadNotice] = useState<string>("");
  const [selectedToolId, setSelectedToolId] = useState<ToolId | null>(null);
  const [selectedModel, setSelectedModel] = useState<ModelOption>("auto");
  const [selectedThinking, setSelectedThinking] = useState<ThinkingLevel>("medium");
  const [modelCapsMap, setModelCapsMap] =
    useState<Record<"gemini-4-hydrogen" | "gemini-helium", ThinkingLevel[]>>(DEFAULT_MODEL_CAPS);
  const [loading, setLoading] = useState(false);
  const [typingMsgId, setTypingMsgId] = useState<string | null>(null);
  const [typingProgress, setTypingProgress] = useState(0);
  const [livePhase, setLivePhase] = useState(0);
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
  const dragDepthRef = useRef(0);
  const abortRef = useRef<AbortController | null>(null);
  const typingTimerRef = useRef<number | null>(null);
  const endRef = useRef<HTMLDivElement>(null);

  const activeTool = CHAT_TOOLS.find((t) => t.id === selectedToolId) ?? null;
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

  const clearPendingPreviews = useCallback((items: PendingAttachment[]) => {
    for (const item of items) {
      if (item.previewUrl) URL.revokeObjectURL(item.previewUrl);
    }
  }, []);

  const uploadSingleFile = useCallback(async (file: File) => {
    const localId = `loc_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
    const isImage = file.type.startsWith("image/") || /\.(png|jpe?g|webp|gif)$/i.test(file.name);
    const kind: ChatAttachment["kind"] = isImage
      ? "image"
      : /\.pdf$/i.test(file.name) || file.type === "application/pdf"
        ? "pdf"
        : /\.(txt|md|csv|json)$/i.test(file.name) || file.type.startsWith("text/")
          ? "text"
          : "file";
    const previewUrl = isImage ? URL.createObjectURL(file) : undefined;
    const displayName =
      file.name && file.name.trim()
        ? file.name
        : `gambar-${new Date().toISOString().slice(11, 19).replace(/:/g, "")}.png`;

    if (!isImage && file.size > 10 * 1024 * 1024) {
      setPendingAttachments((prev) => [
        ...prev,
        {
          localId,
          name: displayName,
          mime: file.type || "application/octet-stream",
          sizeBytes: file.size,
          kind,
          uploading: false,
          error: "Maks 10 MB",
        },
      ]);
      return;
    }

    setPendingAttachments((prev) => [
      ...prev,
      {
        localId,
        name: displayName,
        mime: file.type || (isImage ? "image/png" : "application/octet-stream"),
        sizeBytes: file.size,
        kind,
        previewUrl,
        uploading: true,
      },
    ]);

    try {
      const form = new FormData();
      form.append("file", file, displayName);
      const res = await fetch("/api/ai/attachments", { method: "POST", body: form });
      const data = (await res.json()) as {
        ok?: boolean;
        attachment?: ChatAttachment;
        error?: string;
      };
      if (res.status === 401 || res.status === 403) {
        setPendingAttachments((prev) =>
          prev.map((item) =>
            item.localId === localId
              ? {
                  ...item,
                  uploading: false,
                  error: res.status === 401 ? "Sesi berakhir" : "Akses ditolak",
                }
              : item,
          ),
        );
        return;
      }
      if (!res.ok || !data.ok || !data.attachment) {
        setPendingAttachments((prev) =>
          prev.map((item) =>
            item.localId === localId
              ? { ...item, uploading: false, error: data.error || "Gagal unggah" }
              : item,
          ),
        );
        return;
      }
      setPendingAttachments((prev) =>
        prev.map((item) =>
          item.localId === localId
            ? {
                ...item,
                name: data.attachment!.name,
                uploading: false,
                uploaded: data.attachment,
              }
            : item,
        ),
      );
    } catch {
      setPendingAttachments((prev) =>
        prev.map((item) =>
          item.localId === localId ? { ...item, uploading: false, error: "Gagal unggah" } : item,
        ),
      );
    }
  }, []);

  const handleFilesSelected = useCallback(
    (files: FileList | File[]) => {
      const list = Array.from(files);
      if (list.length === 0) return;
      setUploadNotice("");
      const available = Math.max(0, MAX_ATTACHMENTS - pendingAttachments.length);
      if (available === 0) {
        setUploadNotice(`Maksimal ${MAX_ATTACHMENTS} lampiran per pesan.`);
        return;
      }
      const picked = list.slice(0, available);
      if (list.length > available) {
        setUploadNotice(`Hanya ${available} berkas pertama ditambahkan (maks ${MAX_ATTACHMENTS}).`);
      }
      for (const f of picked) {
        void uploadSingleFile(f);
      }
    },
    [pendingAttachments.length, uploadSingleFile],
  );

  // Use ref so unmount cleanup revokes any lingering blob URLs without stale closure
  const pendingRef = useRef<PendingAttachment[]>([]);
  pendingRef.current = pendingAttachments;
  useEffect(
    () => () => {
      for (const item of pendingRef.current) {
        if (item.previewUrl) URL.revokeObjectURL(item.previewUrl);
      }
    },
    [],
  );

  const removePendingAttachment = (localId: string) => {
    setPendingAttachments((prev) => {
      const found = prev.find((p) => p.localId === localId);
      if (found?.previewUrl) URL.revokeObjectURL(found.previewUrl);
      return prev.filter((p) => p.localId !== localId);
    });
    setUploadNotice("");
  };

  const handleComposerPaste = (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
    const items = Array.from(e.clipboardData?.items ?? []);
    const files: File[] = [];
    for (const item of items) {
      if (item.kind === "file") {
        const f = item.getAsFile();
        if (f) files.push(f);
      }
    }
    if (files.length > 0) {
      e.preventDefault();
      handleFilesSelected(files);
    }
  };

  const handleDragEnter = (e: React.DragEvent) => {
    if (!Array.from(e.dataTransfer.types).includes("Files")) return;
    e.preventDefault();
    dragDepthRef.current += 1;
    setIsDraggingFiles(true);
  };

  const handleDragOver = (e: React.DragEvent) => {
    if (!Array.from(e.dataTransfer.types).includes("Files")) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = "copy";
  };

  const handleDragLeave = (e: React.DragEvent) => {
    if (!Array.from(e.dataTransfer.types).includes("Files")) return;
    e.preventDefault();
    dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
    if (dragDepthRef.current === 0) setIsDraggingFiles(false);
  };

  const handleDrop = (e: React.DragEvent) => {
    if (!e.dataTransfer.files?.length) return;
    e.preventDefault();
    dragDepthRef.current = 0;
    setIsDraggingFiles(false);
    handleFilesSelected(e.dataTransfer.files);
  };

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
    <div className="flex h-full flex-col bg-[#10100F] text-[#ECE8E0]">
      <div className="flex h-14 shrink-0 items-center justify-between gap-2 border-b border-[#22201D] px-3.5">
        <span className="text-xs font-semibold tracking-tight text-[#D8D3CA]">Riwayat</span>
        <button
          type="button"
          onClick={() => {
            setSidebarOpen(false);
            setMobileSessionsOpen(false);
          }}
          title="Tutup panel riwayat"
          aria-label="Tutup panel riwayat"
          className="ai-btn-press inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg text-[#8F8A82] hover:bg-white/10 hover:text-white"
        >
          <PanelLeftClose className="hidden h-3.5 w-3.5 md:block" />
          <X className="h-3.5 w-3.5 md:hidden" />
        </button>
      </div>

      <div className="p-2.5">
        <button
          type="button"
          onClick={handleNewSession}
          className="ai-btn-press flex h-9 w-full cursor-pointer items-center gap-2 rounded-xl border border-[#2C2A26] bg-[#181715] px-3 text-xs font-semibold text-[#F4F1EC] hover:border-[#F6BA42]/50 hover:bg-[#1F1E1B]"
        >
          <MessageSquarePlus className="h-3.5 w-3.5 text-[#F6BA42]" />
          <span>Obrolan Baru</span>
        </button>
      </div>

      <div className="ai-dark-scroll flex-1 overflow-y-auto px-2.5 pb-3">
        {loadingSessions ? (
          <p className="px-2 py-6 text-center text-[11px] text-[#7D776F]">Memuat riwayat…</p>
        ) : sessions.length === 0 ? (
          <p className="px-2 py-6 text-center text-[11px] leading-relaxed text-[#7D776F]">
            Belum ada riwayat percakapan.
          </p>
        ) : (
          <div className="space-y-1">
            {sessions.map((s) => {
              const isCurrent = s.id === activeSessionId;
              return (
                <div
                  key={s.id}
                  className={`group flex items-center gap-1.5 rounded-xl px-2.5 py-2 transition-[background-color,color,transform] duration-250 ease-[cubic-bezier(0.16,1,0.3,1)] ${
                    isCurrent
                      ? "bg-[#22201C] text-[#F4F1EC]"
                      : "text-[#B8B2A9] hover:bg-white/5 hover:text-[#ECE8E0]"
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => {
                      setMobileSessionsOpen(false);
                      void loadSessionDetail(s.id);
                    }}
                    className="ai-btn-press min-w-0 flex-1 cursor-pointer text-left"
                  >
                    <p className="truncate text-xs font-medium leading-snug">{s.title}</p>
                    <p className="mt-0.5 truncate text-[10px] text-[#7D776F]">
                      {s.messageCount} pesan · {formatSessionTime(s.updatedAt)}
                    </p>
                  </button>
                  {confirmDeleteId === s.id ? (
                    <div className="flex shrink-0 items-center gap-1">
                      <button
                        type="button"
                        onClick={() => void handleDeleteSession(s.id)}
                        className="rounded-md bg-[#BE2930] px-1.5 py-0.5 text-[10px] font-semibold text-white hover:bg-[#8E1E24] cursor-pointer"
                      >
                        Hapus
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(null)}
                        className="rounded-md bg-white/10 px-1.5 py-0.5 text-[10px] font-medium text-[#D8D3CA] hover:bg-white/20 cursor-pointer"
                      >
                        Batal
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(s.id)}
                      aria-label={`Hapus ${s.title}`}
                      className="ai-btn-press inline-flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded-md text-[#7D776F] opacity-100 hover:bg-[#BE2930]/25 hover:text-[#EF844F] md:opacity-0 md:group-hover:opacity-100"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {activeSessionId && messages.length >= 3 ? (
        <div className="border-t border-[#22201D] p-2.5">
          <button
            type="button"
            disabled={compacting}
            onClick={() => void handleCompactNow()}
            className="ai-btn-press flex h-8 w-full cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-[#2C2A26] bg-[#181715] px-2.5 text-[11px] font-medium text-[#C9C3BA] hover:border-[#F6BA42]/45 hover:text-white disabled:opacity-50"
          >
            <Minimize2 className={`h-3 w-3 ${compacting ? "animate-pulse" : ""}`} />
            <span>{compacting ? "Meringkas…" : "Ringkas Percakapan"}</span>
          </button>
        </div>
      ) : null}
    </div>
  );

  const composer = (
    <div className="mx-auto w-full max-w-[740px]">
      <div className="ai-composer-card rounded-[22px] border border-[#2C2A26] bg-[#181715] shadow-[0_14px_40px_-22px_rgba(0,0,0,0.85)] hover:border-[#3A3732] focus-within:border-[#F6BA42]/60">
        {/* Minimal header band */}
        <div
          className="flex h-8 items-center justify-between gap-2 px-4 pt-1.5 text-[11px] transition-colors duration-250"
          style={{ color: activeTool ? "#C9C3BA" : "#8E8880" }}
        >
          <span
            key={activeTool?.id ?? "default"}
            className="ai-msg-in flex min-w-0 items-center gap-2 truncate"
          >
            {activeTool ? (
              <>
                <activeTool.icon
                  className="size-3.5 shrink-0"
                  style={{ color: activeTool.color }}
                  aria-hidden="true"
                />
                <span className="truncate">{activeTool.hint}</span>
              </>
            ) : (
              <span className="truncate">
                Ketik{" "}
                <kbd className="rounded bg-white/10 px-1 font-mono text-[10px] text-[#EDE9E1]">
                  /
                </kbd>{" "}
                untuk memilih mode atau tempel link postingan IG
              </span>
            )}
          </span>
        </div>

        {/* Flush inner input surface (no nested box) */}
        <div>
          {/* Selected IG post context chips */}
          {selectedPosts.length > 0 ? (
            <div className="ai-dark-scroll flex items-center gap-2 overflow-x-auto px-3.5 pb-1 pt-2.5">
              {selectedPosts.map((post) => (
                <div
                  key={post.code}
                  className="ai-msg-in flex max-w-[220px] shrink-0 items-center gap-2 rounded-xl border border-[#F6BA42]/40 bg-[#211F1B] p-1 pr-2"
                >
                  {post.thumb ? (
                    <img
                      src={post.thumb}
                      alt={post.title}
                      className="h-9 w-9 shrink-0 rounded-lg object-cover"
                    />
                  ) : (
                    <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#2A2723] text-[9px] font-bold text-[#9E988F]">
                      IG
                    </span>
                  )}
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[11px] font-semibold leading-tight text-[#F4F1EC]">
                      {post.title}
                    </p>
                    <p className="truncate text-[9.5px] text-[#9E988F]">
                      {post.mediaType === "reel" ? "Reels" : post.mediaType === "carousel" ? "Carousel" : "Foto"} · {post.likes.toLocaleString("id-ID")} suka
                    </p>
                  </div>
                  <button
                    type="button"
                    aria-label={`Hapus konteks ${post.title}`}
                    onClick={() =>
                      setSelectedPosts((prev) => prev.filter((p) => p.code !== post.code))
                    }
                    className="ai-btn-press inline-flex size-5 shrink-0 cursor-pointer items-center justify-center rounded-full text-[#9E988F] hover:bg-white/10 hover:text-white"
                  >
                    <X className="size-3" />
                  </button>
                </div>
              ))}
            </div>
          ) : null}

          {/* Attached files thumbnail strip */}
          {pendingAttachments.length > 0 ? (
            <div className="ai-dark-scroll flex items-start gap-2.5 overflow-x-auto px-3.5 pb-1.5 pt-3.5">
              {pendingAttachments.map((att) => {
                const isImg = att.kind === "image" && (att.previewUrl || att.uploaded?.url);
                const ext = fileExtLabel(att.name, att.mime);
                return (
                  <div
                    key={att.localId}
                    className={`ai-msg-in group relative shrink-0 ${
                      isImg
                        ? "h-16 w-16 rounded-xl border bg-[#1E1C19]"
                        : "flex h-16 w-[184px] items-center gap-2.5 rounded-xl border bg-[#1E1C19] px-2.5 pr-7"
                    } ${
                      att.error ? "border-[#BE2930]/80" : "border-[#36322C]"
                    }`}
                  >
                    {isImg ? (
                      <button
                        type="button"
                        onClick={() =>
                          setLightboxImage({
                            url: att.uploaded?.url ?? att.previewUrl!,
                            name: att.name,
                          })
                        }
                        aria-label={`Pratinjau ${att.name}`}
                        className="block h-full w-full cursor-pointer overflow-hidden rounded-[11px]"
                      >
                        <img
                          src={att.previewUrl ?? att.uploaded?.url}
                          alt={att.name}
                          className="h-full w-full object-cover"
                        />
                      </button>
                    ) : (
                      <>
                        <span
                          className={`inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-[10px] font-bold ${
                            att.kind === "pdf"
                              ? "bg-[#BE2930]/20 text-[#EF844F]"
                              : ext === "CSV" || ext === "XLSX"
                                ? "bg-[#6DA06F]/20 text-[#B6E9D2]"
                                : "bg-[#F6BA42]/15 text-[#F6BA42]"
                          }`}
                        >
                          {ext === "CSV" || ext === "XLSX" ? (
                            <FileSpreadsheet className="h-4 w-4" aria-hidden="true" />
                          ) : (
                            <FileText className="h-4 w-4" aria-hidden="true" />
                          )}
                        </span>
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-[11.5px] font-semibold leading-tight text-[#F4F1EC]">
                            {att.name}
                          </p>
                          <p
                            className={`mt-0.5 truncate text-[10px] ${
                              att.error ? "text-[#EF844F]" : "text-[#8F8A82]"
                            }`}
                          >
                            {att.error
                              ? att.error
                              : att.uploading
                                ? "Mengunggah…"
                                : `${ext} · ${formatBytes(att.sizeBytes)}`}
                          </p>
                        </div>
                      </>
                    )}

                    {/* Upload spinner / error dot for image thumbnails */}
                    {isImg && att.uploading ? (
                      <span className="pointer-events-none absolute inset-0 flex items-center justify-center rounded-[11px] bg-black/55">
                        <Loader2 className="h-4 w-4 animate-spin text-[#F6BA42]" />
                      </span>
                    ) : null}
                    {isImg && att.error ? (
                      <span
                        title={att.error}
                        className="pointer-events-none absolute inset-x-1 bottom-1 truncate rounded-md bg-[#BE2930]/95 px-1 py-0.5 text-center text-[9px] font-semibold text-white"
                      >
                        Gagal
                      </span>
                    ) : null}

                    {/* Remove button */}
                    <button
                      type="button"
                      onClick={() => removePendingAttachment(att.localId)}
                      aria-label={`Hapus ${att.name}`}
                      className="ai-btn-press absolute right-1 top-1 z-10 inline-flex h-5 w-5 cursor-pointer items-center justify-center rounded-full border border-white/15 bg-[#141414]/90 text-[#F4F1EC] shadow-md backdrop-blur-xs hover:border-[#BE2930] hover:bg-[#BE2930] hover:text-white"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </div>
                );
              })}
            </div>
          ) : null}

          {uploadNotice ? (
            <p className="px-3.5 pt-2 text-[11px] font-medium text-[#EF844F]">{uploadNotice}</p>
          ) : null}

          <textarea
            ref={textareaRef}
            rows={1}
            value={input}
            onPaste={handleComposerPaste}
            onChange={(e) => {
              setInput(e.target.value);
              adjustHeight();
            }}
            onKeyDown={(e) => {
              if (e.nativeEvent.isComposing) return;
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                void sendMessage();
              } else if (e.key === "/" && input === "") {
                e.preventDefault();
                setToolMenuOpen(true);
                setModelMenuOpen(false);
              } else if (e.key === "Backspace" && input === "" && selectedToolId) {
                e.preventDefault();
                setSelectedToolId(null);
              }
            }}
            placeholder={
              activeTool?.placeholder ?? "Tanya @surabaya atau tempel gambar..."
            }
            style={activeTool ? { caretColor: activeTool.color } : undefined}
            className="ai-dark-scroll ai-textarea-smooth block min-h-[48px] max-h-[180px] w-full resize-none overflow-y-hidden bg-transparent px-4 pb-1 pt-2.5 text-[14px] leading-relaxed text-[#F4F1EC] placeholder:text-[#7D776F] focus:outline-none sm:min-h-[50px] [@media(pointer:coarse)]:text-base"
          />

          <input
            ref={fileInputRef}
            type="file"
            multiple
            accept={ACCEPTED_FILE_TYPES}
            className="hidden"
            onChange={(e) => {
              if (e.target.files) handleFilesSelected(e.target.files);
              e.target.value = "";
            }}
          />

          <div className="flex flex-wrap items-center gap-1.5 px-3 pb-3 pt-1">
            {/* Upload button */}
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              title="Lampirkan gambar atau dokumen (maks 10 MB)"
              aria-label="Lampirkan berkas atau gambar"
              className="ai-btn-press inline-flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-full bg-[#1F1E1C] text-[#C9C3BA] ring-1 ring-[#312E29] hover:bg-white/8 hover:text-white hover:ring-[#4A463F]"
            >
              <Paperclip className="size-3.5" aria-hidden="true" />
            </button>

            {/* Post context picker */}
            <div className="relative">
              <button
                type="button"
                aria-expanded={postPickerOpen}
                onClick={() => {
                  setPostPickerOpen((v) => !v);
                  setToolMenuOpen(false);
                  setModelMenuOpen(false);
                }}
                title="Pilih postingan @surabaya sebagai konteks"
                aria-label="Pilih postingan @surabaya"
                className={`ai-btn-press inline-flex h-8 shrink-0 cursor-pointer items-center gap-1.5 rounded-full px-2.5 text-[11.5px] font-medium ring-1 ${
                  selectedPosts.length > 0 || postPickerOpen
                    ? "bg-[#F6BA42]/14 text-[#F6BA42] ring-[#F6BA42]/50"
                    : "bg-[#1F1E1C] text-[#E5E0D7] ring-[#312E29] hover:bg-white/6 hover:ring-[#4A463F]"
                }`}
              >
                <LayoutGrid className="size-3.5 shrink-0" aria-hidden="true" />
                <span className="hidden sm:inline">Postingan</span>
                {selectedPosts.length > 0 ? (
                  <span className="inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-[#F6BA42] px-1 text-[10px] font-bold text-[#141414]">
                    {selectedPosts.length}
                  </span>
                ) : null}
              </button>
              <PostPickerPopover
                open={postPickerOpen}
                onClose={() => setPostPickerOpen(false)}
                selectedCodes={selectedPosts.map((p) => p.code)}
                onChangeSelected={setSelectedPosts}
              />
            </div>

            {/* Tool picker */}
            <div ref={toolMenuRef} className="relative">
              <div className="flex items-center rounded-full bg-[#1F1E1C] ring-1 ring-[#312E29] transition-colors duration-200 hover:ring-[#4A463F]">
                <button
                  type="button"
                  aria-expanded={toolMenuOpen}
                  aria-haspopup="menu"
                  onClick={() => {
                    setToolMenuOpen((v) => !v);
                    setModelMenuOpen(false);
                    setPostPickerOpen(false);
                  }}
                  className="ai-btn-press inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-full px-2.5 text-[11.5px] font-medium text-[#E5E0D7] hover:bg-white/6"
                >
                  {activeTool ? (
                    <activeTool.icon
                      key={activeTool.id}
                      className="ai-icon-pop size-3.5 shrink-0"
                      style={{ color: activeTool.color }}
                      aria-hidden="true"
                    />
                  ) : (
                    <Settings2 className="size-3.5 shrink-0 text-[#9E988F]" aria-hidden="true" />
                  )}
                  <span className="max-w-[92px] truncate sm:max-w-none">
                    {activeTool?.label ?? "Mode"}
                  </span>
                  <ChevronDown
                    className={`size-3 shrink-0 text-[#8F8A82] transition-transform duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] ${
                      toolMenuOpen ? "rotate-180" : ""
                    }`}
                  />
                </button>
                {activeTool ? (
                  <button
                    type="button"
                    aria-label={`Hapus mode ${activeTool.label}`}
                    onClick={() => {
                      setSelectedToolId(null);
                      textareaRef.current?.focus();
                    }}
                    className="ai-btn-press ai-icon-pop mr-1 inline-flex size-5 cursor-pointer items-center justify-center rounded-full text-[#9E988F] hover:bg-white/10 hover:text-white"
                  >
                    <X className="size-3" />
                  </button>
                ) : null}
              </div>

              {toolMenuOpen ? (
                <div
                  role="menu"
                  aria-label="Pilih mode asisten"
                  className="ai-popover-up absolute bottom-10 left-0 z-40 w-[268px] rounded-2xl border border-[#3D3933] bg-[#161513] p-1.5 text-[#F4F1EC] shadow-[0_22px_50px_-10px_rgba(0,0,0,0.9)] ring-1 ring-white/5"
                >
                  <div className="flex items-center justify-between px-2 pb-1 pt-1 text-[10.5px] text-[#8F8A82]">
                    <span>Mode Asisten</span>
                    <span>ESC tutup</span>
                  </div>
                  {CHAT_TOOLS.map((item) => {
                    const Icon = item.icon;
                    const isSelected = item.id === selectedToolId;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setSelectedToolId(isSelected ? null : item.id);
                          setToolMenuOpen(false);
                          textareaRef.current?.focus();
                        }}
                        className={`ai-btn-press flex w-full cursor-pointer items-center gap-2.5 rounded-xl px-2 py-2 text-left ${
                          isSelected ? "bg-white/10" : "hover:bg-white/6"
                        }`}
                      >
                        <span
                          className="inline-flex size-7 shrink-0 items-center justify-center rounded-lg bg-[#252320] transition-transform duration-150"
                          style={{ color: item.color }}
                        >
                          <Icon className="size-3.5" aria-hidden="true" />
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-xs font-semibold text-[#F4F1EC]">
                            {item.label}
                          </span>
                          <span className="block truncate text-[10.5px] text-[#9E988F]">
                            {item.hint}
                          </span>
                        </span>
                        {isSelected ? (
                          <Check className="ai-icon-pop size-3.5 shrink-0 text-[#F6BA42]" />
                        ) : null}
                      </button>
                    );
                  })}
                </div>
              ) : null}
            </div>

            <div className="min-w-0 flex-1" />

            {/* Model picker */}
            <div ref={modelMenuRef} className="relative">
              <button
                type="button"
                aria-expanded={modelMenuOpen}
                aria-haspopup="menu"
                onClick={() => {
                  setModelMenuOpen((v) => !v);
                  setToolMenuOpen(false);
                  setPostPickerOpen(false);
                }}
                className="ai-btn-press inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-full px-2.5 text-[11.5px] font-medium text-[#C9C3BA] hover:bg-white/8 hover:text-white"
              >
                <span className="sm:hidden">{activeModelMeta.short}</span>
                <span className="hidden sm:inline">{activeModelMeta.label}</span>
                {selectedModel !== "offline" ? (
                  <span className="rounded bg-white/10 px-1.5 py-0.5 text-[9.5px] font-semibold uppercase tracking-wide text-[#F6BA42]">
                    {THINKING_META[selectedThinking].short}
                  </span>
                ) : null}
                <ChevronDown
                  className={`size-3 shrink-0 opacity-70 transition-transform duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] ${
                    modelMenuOpen ? "rotate-180" : ""
                  }`}
                />
              </button>

              {modelMenuOpen ? (
                <>
                  {/* Mobile backdrop so user can tap outside to close cleanly */}
                  <button
                    type="button"
                    aria-label="Tutup menu model"
                    onClick={() => setModelMenuOpen(false)}
                    className="fixed inset-0 z-30 cursor-default bg-black/45 md:hidden"
                  />
                  <div
                    role="menu"
                    aria-label="Pilih model dan tingkat berpikir"
                    className="ai-popover-up-right max-md:fixed max-md:inset-x-3 max-md:bottom-24 max-md:z-40 max-md:flex max-md:flex-col-reverse max-md:items-stretch max-md:gap-2 md:absolute md:bottom-10 md:right-0 md:z-40"
                  >
                    {/* Container Model (independen, ukuran tetap tidak ikut berubah oleh Thinking) */}
                    <div className="w-full rounded-2xl border border-[#3D3933] bg-[#161513] p-2 shadow-[0_22px_50px_-10px_rgba(0,0,0,0.9)] ring-1 ring-white/5 md:w-[212px]">
                      <p className="px-2 pb-1 text-[10px] font-semibold uppercase tracking-wider text-[#8F8A82]">
                        Model
                      </p>
                      <div className="space-y-0.5">
                        {MODEL_OPTIONS.map((opt) => {
                          const active = opt.id === selectedModel;
                          return (
                            <button
                              key={opt.id}
                              type="button"
                              role="menuitem"
                              onClick={() => {
                                setSelectedModel(opt.id);
                                textareaRef.current?.focus();
                              }}
                              className={`ai-btn-press flex h-8 w-full cursor-pointer items-center justify-between rounded-xl px-2.5 text-xs ${
                                active
                                  ? "bg-white/10 font-semibold text-[#F4F1EC]"
                                  : "text-[#B5AFA5] hover:bg-white/6 hover:text-white"
                              }`}
                            >
                              <span className="truncate">{opt.label}</span>
                              {active ? (
                                <Check className="ai-icon-pop size-3.5 shrink-0 text-[#F6BA42]" />
                              ) : null}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {/* Container Thinking (benar-benar terpisah, di kanan Model pada desktop, di atas Model pada mobile) */}
                    {availableThinkingLevels.length > 0 ? (
                      <div
                        key={selectedModel}
                        className="ai-popover-up-right w-full rounded-2xl border border-[#3D3933] bg-[#161513] p-2 shadow-[0_22px_50px_-10px_rgba(0,0,0,0.9)] ring-1 ring-white/5 md:absolute md:bottom-0 md:left-[calc(100%+8px)] md:w-[148px]"
                      >
                        <div className="mb-1 flex items-center justify-between px-2">
                          <span className="text-[10px] font-semibold uppercase tracking-wider text-[#8F8A82]">
                            Thinking
                          </span>
                        </div>
                        <div className="flex flex-wrap gap-1 md:flex-col md:gap-0 md:space-y-0.5">
                          {availableThinkingLevels.map((lvl) => {
                            const isSel = selectedThinking === lvl;
                            return (
                              <button
                                key={lvl}
                                type="button"
                                onClick={() => {
                                  setSelectedThinking(lvl);
                                  try {
                                    window.localStorage.setItem("svs_ai_thinking", lvl);
                                  } catch {
                                    // ignore
                                  }
                                }}
                                className={`ai-btn-press flex h-8 cursor-pointer items-center justify-between rounded-xl px-2.5 text-[11px] whitespace-nowrap md:w-full ${
                                  isSel
                                    ? "bg-[#F6BA42]/16 font-semibold text-[#F6BA42]"
                                    : "text-[#B5AFA5] hover:bg-white/6 hover:text-[#F4F1EC]"
                                }`}
                              >
                                <span>{THINKING_META[lvl].label}</span>
                                {isSel ? (
                                  <Check className="ai-icon-pop ml-1.5 hidden size-3.5 shrink-0 text-[#F6BA42] md:block" />
                                ) : null}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    ) : null}
                  </div>
                </>
              ) : null}
            </div>

            {/* Kirim / Stop morph button */}
            <button
              type="button"
              disabled={!loading && !typingMsgId && !canSend}
              onClick={() => (loading || typingMsgId ? stopRequest() : void sendMessage())}
              aria-label={loading || typingMsgId ? "Hentikan proses" : "Kirim pesan"}
              className={`ai-btn-press inline-flex h-8 shrink-0 items-center justify-center gap-1.5 rounded-full px-3 text-xs font-semibold ${
                loading || typingMsgId
                  ? "cursor-pointer bg-[#BE2930] text-white shadow-[0_0_16px_-4px_rgba(190,41,48,0.65)] hover:bg-[#8E1E24]"
                  : canSend
                    ? "cursor-pointer bg-[#F6BA42] text-[#141414] shadow-[0_0_18px_-6px_rgba(246,186,66,0.7)] hover:bg-[#F7C760]"
                    : "cursor-not-allowed bg-[#252320] text-[#6E6961]"
              }`}
            >
              {loading || typingMsgId ? (
                <span key="stop" className="ai-icon-pop inline-flex items-center gap-1.5">
                  <span className="max-sm:hidden">Stop</span>
                  <span
                    aria-hidden="true"
                    className="size-2 rounded-[2px] bg-white"
                    style={{ animation: "agent-stop-breathe 1.6s ease-in-out infinite" }}
                  />
                </span>
              ) : (
                <span key="send" className="ai-icon-pop inline-flex items-center gap-1.5">
                  <span className="max-sm:hidden">Kirim</span>
                  <CornerDownLeft className="size-3.5" />
                </span>
              )}
            </button>
          </div>
        </div>
      </div>

      {/* Initial quick prompt pills — shown only on welcome screen */}
      {isEmpty ? (
        <div className="mt-3.5 flex flex-wrap justify-center gap-2">
          {QUICK_PROMPTS.map((q, idx) => (
            <button
              key={q.text}
              type="button"
              style={{ animationDelay: `${140 + idx * 65}ms` }}
              onClick={() => void sendMessage(q.text, q.tool ?? null)}
              className="ai-btn-press ai-pill-in cursor-pointer rounded-full border border-[#2F2C28] bg-[#1A1917] px-3.5 py-1.5 text-[11.5px] font-medium whitespace-nowrap text-[#C9C3BA] hover:-translate-y-px hover:border-[#F6BA42]/50 hover:bg-[#23211E] hover:text-white"
            >
              {q.text}
            </button>
          ))}
        </div>
      ) : null}
    </div>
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
            <div className="ai-dark-scroll flex-1 overflow-y-auto px-4 py-6 sm:px-10">
              <div className="mx-auto flex w-full max-w-[740px] flex-col gap-6">
                {compactSummary ? (
                  <div className="ai-msg-in rounded-xl border border-[#2F2C28] bg-[#1A1917] px-3.5 py-2.5 text-[11.5px] leading-relaxed text-[#B8B2A9]">
                    <p className="mb-1 flex items-center gap-1.5 text-[10.5px] font-semibold text-[#F6BA42]">
                      <Minimize2 className="h-3 w-3" />
                      <span>Ringkasan percakapan sebelumnya</span>
                    </p>
                    <p className="whitespace-pre-line">{compactSummary}</p>
                  </div>
                ) : null}

                {messages.map((m, msgIdx) => {
                  const isLastAssistant =
                    !loading &&
                    typingMsgId !== m.id &&
                    m.role === "assistant" &&
                    msgIdx === messages.length - 1;
                  const prevUser =
                    msgIdx > 0 && messages[msgIdx - 1].role === "user"
                      ? messages[msgIdx - 1]
                      : undefined;
                  const followUps = isLastAssistant
                    ? followUpPool.length > 0
                      ? followUpPool
                      : getFollowUpSuggestions(
                          prevUser?.content ?? "",
                          m.content,
                          prevUser?.tool,
                        )
                    : [];

                  return (
                    <div
                      key={m.id}
                      className={`flex gap-3 ${
                        m.role === "user"
                          ? "ai-user-msg-in justify-end"
                          : "ai-bot-msg-in justify-start"
                      }`}
                    >
                      {m.role === "assistant" ? (
                        <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-[9px] bg-[#F6BA42] text-[10px] font-extrabold text-[#141414]">
                          AI
                        </div>
                      ) : null}

                      <div
                        className={
                          m.role === "user"
                            ? "max-w-[82%] sm:max-w-[68%]"
                            : "min-w-0 flex-1 space-y-2"
                        }
                      >
                        {m.role === "assistant" && m.trace && m.trace.length > 0 ? (
                          <AiThinkingTrace nodes={m.trace} />
                        ) : null}

                        <div
                          className={
                            m.role === "user"
                              ? "rounded-[16px_16px_4px_16px] bg-[#BE2930] px-4 py-2.5 text-[13.5px] leading-relaxed text-white"
                              : "rounded-[4px_16px_16px_16px] border border-[#2C2A26] bg-[#1C1B19] px-4 py-3 text-[13.5px] leading-relaxed text-[#ECE8E0]"
                          }
                        >
                          {m.attachments && m.attachments.length > 0 ? (
                            <div className="mb-2.5 flex flex-wrap gap-2">
                              {m.attachments.map((att) =>
                                att.kind === "image" ? (
                                  <button
                                    key={att.id}
                                    type="button"
                                    onClick={() => setLightboxImage({ url: att.url, name: att.name })}
                                    aria-label={`Buka gambar ${att.name}`}
                                    className="ai-btn-press block h-24 w-24 cursor-pointer overflow-hidden rounded-xl border border-white/20 bg-black/20 sm:h-28 sm:w-28"
                                  >
                                    <img
                                      src={att.url}
                                      alt={att.name}
                                      className="h-full w-full object-cover"
                                    />
                                  </button>
                                ) : (
                                  <a
                                    key={att.id}
                                    href={`${att.url}?download=1&name=${encodeURIComponent(att.name)}`}
                                    className="ai-btn-press flex max-w-[220px] items-center gap-2 rounded-xl border border-white/20 bg-black/20 px-2.5 py-2 text-left text-white hover:bg-black/30"
                                  >
                                    <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-white/15">
                                      <FileText className="h-4 w-4" aria-hidden="true" />
                                    </span>
                                    <span className="min-w-0 flex-1">
                                      <span className="block truncate text-[11.5px] font-semibold leading-tight">
                                        {att.name}
                                      </span>
                                      <span className="mt-0.5 block text-[10px] text-white/75">
                                        {fileExtLabel(att.name, att.mime)} · {formatBytes(att.sizeBytes)}
                                      </span>
                                    </span>
                                  </a>
                                ),
                              )}
                            </div>
                          ) : null}
                          {m.role === "assistant" ? (
                            <AiMessageMarkdown
                              content={
                                typingMsgId === m.id ? m.content.slice(0, typingProgress) : m.content
                              }
                              streaming={typingMsgId === m.id}
                            />
                          ) : (
                            <p className="whitespace-pre-line">{m.content}</p>
                          )}
                          {m.actions && m.actions.length > 0 && typingMsgId !== m.id ? (
                            <div className="mt-3 flex flex-wrap gap-1.5 border-t border-[#2B2824] pt-2.5">
                              {m.actions.map((act, idx) => (
                                <button
                                  key={idx}
                                  type="button"
                                  onClick={() =>
                                    onExecuteAction({
                                      type: act.type,
                                      target: act.target,
                                      payload: act.payload,
                                    })
                                  }
                                  className="group ai-btn-press inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-[#44403A] bg-[#26231F] px-3 py-1 text-[11.5px] font-semibold text-[#F6BA42] hover:border-[#F6BA42]/65 hover:bg-[#2F2B25]"
                                >
                                  <span>{act.label}</span>
                                  <ArrowRight className="h-3 w-3 transition-transform duration-200 group-hover:translate-x-0.5" />
                                </button>
                              ))}
                            </div>
                          ) : null}
                        </div>

                        {followUps.length > 0 ? (
                          <div className="flex flex-wrap gap-1.5 pt-1">
                            {followUps.map((f, fIdx) => (
                              <button
                                key={`${m.id}-${f.text}`}
                                type="button"
                                style={{ animationDelay: `${180 + fIdx * 75}ms` }}
                                onClick={() => void sendMessage(f.text, f.tool ?? null)}
                                className="ai-btn-press ai-pill-in cursor-pointer rounded-full border border-[#2C2925] bg-[#181715] px-3 py-1 text-[11px] font-medium whitespace-nowrap text-[#B8B2A9] hover:border-[#F6BA42]/55 hover:bg-[#22201C] hover:text-[#F4F1EC]"
                              >
                                {f.text}
                              </button>
                            ))}
                          </div>
                        ) : null}
                      </div>
                    </div>
                  );
                })}

                {loading ? (
                  <div className="ai-bot-msg-in flex justify-start gap-3">
                    <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-[9px] bg-[#F6BA42]/20 text-[10px] font-extrabold text-[#F6BA42]">
                      AI
                    </div>
                    <div className="min-w-0 flex-1 space-y-2 pt-0.5">
                      <AiThinkingTrace nodes={liveNodes} isWorking />
                      <div className="inline-flex items-center gap-2 rounded-[4px_14px_14px_14px] border border-[#2C2A26] bg-[#1C1B19]/85 px-3.5 py-2 text-[11.5px] text-[#B8B2A9]">
                        <span className="inline-flex items-center gap-1" aria-hidden="true">
                          <span className="ai-dot-pulse size-1.5 rounded-full bg-[#F6BA42]" />
                          <span
                            className="ai-dot-pulse size-1.5 rounded-full bg-[#F6BA42]"
                            style={{ animationDelay: "180ms" }}
                          />
                          <span
                            className="ai-dot-pulse size-1.5 rounded-full bg-[#F6BA42]"
                            style={{ animationDelay: "360ms" }}
                          />
                        </span>
                        <span>
                          {livePhase === 0
                            ? "Mengumpulkan data…"
                            : livePhase === 1
                              ? "Memeriksa alat & konteks…"
                              : livePhase === 2
                                ? "Berpikir & menganalisis…"
                                : "Mengetik jawaban…"}
                        </span>
                      </div>
                    </div>
                  </div>
                ) : null}

                <div ref={endRef} />
              </div>
            </div>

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
