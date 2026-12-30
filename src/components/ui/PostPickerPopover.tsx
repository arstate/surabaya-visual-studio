"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  Bookmark,
  Check,
  ChevronDown,
  Film,
  Flame,
  Heart,
  Image as ImageIcon,
  Layers,
  Loader2,
  MessageCircle,
  RefreshCw,
  Search,
  X,
} from "lucide-react";
import { formatIdNumber, formatShortDateId } from "@/lib/format";
import type { ArchivePost, FeedSyncPayload } from "@/types/studio";

export interface PostPickerPopoverProps {
  open: boolean;
  onClose: () => void;
  selectedCodes: string[];
  onChangeSelected: (posts: ArchivePost[]) => void;
}

type PickerSource = "surabaya" | "koleksi" | "tren_ig";
type MediaFilter = "all" | "reel" | "feed";
type SortMode = "latest" | "likes" | "comments";

const SORT_OPTIONS: ReadonlyArray<{ value: SortMode; label: string }> = [
  { value: "latest", label: "Terbaru" },
  { value: "likes", label: "Suka Terbanyak" },
  { value: "comments", label: "Komentar Terbanyak" },
];

const IG_CODE_RE = /instagram\.com\/(?:reel|reels|p|tv)\/([A-Za-z0-9_-]+)/i;

function mediaLabel(type: string): { text: string; Icon: typeof ImageIcon } {
  if (type === "reel") return { text: "Reels", Icon: Film };
  if (type === "carousel") return { text: "Carousel", Icon: Layers };
  return { text: "Foto", Icon: ImageIcon };
}

function defaultAspectRatio(type: string): string {
  return type === "reel" ? "9 / 16" : "4 / 5";
}

function extractIgCode(raw: string): string | null {
  const m = IG_CODE_RE.exec(raw.trim());
  return m ? m[1] : null;
}

export function PostPickerPopover({
  open,
  onClose,
  selectedCodes,
  onChangeSelected,
}: PostPickerPopoverProps) {
  const [mounted, setMounted] = useState(false);
  const [posts, setPosts] = useState<ArchivePost[]>([]);
  const [sourceTab, setSourceTab] = useState<PickerSource>("surabaya");
  const [savedPosts, setSavedPosts] = useState<ArchivePost[]>([]);
  const [trendPosts, setTrendPosts] = useState<ArchivePost[]>([]);
  const [trendUsername, setTrendUsername] = useState("");
  const [loadingExtra, setLoadingExtra] = useState(false);
  const [loading, setLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<MediaFilter>("all");
  const [sort, setSort] = useState<SortMode>("latest");
  const [sortOpen, setSortOpen] = useState(false);
  const [brokenThumbs, setBrokenThumbs] = useState<Record<string, boolean>>({});
  const [ratios, setRatios] = useState<Record<string, string>>({});
  const [colCount, setColCount] = useState(3);
  const fetchedRef = useRef(false);
  const fetchedSavedRef = useRef(false);
  const fetchedTrendRef = useRef(false);
  const selectedCodesRef = useRef<string[]>(selectedCodes);
  const postCacheRef = useRef<Map<string, ArchivePost>>(new Map());
  const searchRef = useRef<HTMLInputElement>(null);
  const sortRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setMounted(true);
    const updateCols = () => {
      const w = window.innerWidth;
      setColCount(w >= 1024 ? 3 : w >= 640 ? 2 : 1);
    };
    updateCols();
    window.addEventListener("resize", updateCols);
    return () => window.removeEventListener("resize", updateCols);
  }, []);

  useEffect(() => {
    selectedCodesRef.current = selectedCodes;
  }, [selectedCodes]);

  // Lock background scroll while modal is open
  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, [open]);

  const loadFeed = useCallback(async (forceRefresh: boolean) => {
    if (forceRefresh) {
      setRefreshing(true);
    } else {
      setLoading(true);
    }
    setError("");
    try {
      const url = forceRefresh ? "/api/meta-feed?refresh=1" : "/api/meta-feed";
      const res = await fetch(url);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = (await res.json()) as Partial<FeedSyncPayload>;
      if (!Array.isArray(data.posts)) {
        throw new Error("Format data feed tidak sesuai.");
      }
      setPosts(data.posts);
      for (const p of data.posts) {
        postCacheRef.current.set(p.code, p);
      }
      fetchedRef.current = true;
      if (forceRefresh) {
        setBrokenThumbs({});
        setRatios({});
      }
    } catch {
      setError("Gagal memuat daftar postingan.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  const loadSavedSource = useCallback(async () => {
    setLoadingExtra(true);
    try {
      const res = await fetch("/api/radar/saved", { cache: "no-store" });
      if (!res.ok) return;
      const json = (await res.json()) as {
        items?: Array<{
          id: string;
          title: string;
          caption: string;
          sourceAccount: string;
          mediaType: "reel" | "carousel" | "photo";
          thumbUrl: string;
          mediaUrl: string;
          permalink: string;
          likes: number;
          comments: number;
          createdAt: string;
        }>;
      };
      const mapped: ArchivePost[] = (json.items ?? []).map((it) => ({
        code: it.id,
        date: it.createdAt.slice(0, 10),
        mediaType: it.mediaType,
        title: `${it.sourceAccount ? `${it.sourceAccount} · ` : ""}${it.title}`,
        caption: it.caption,
        likes: it.likes,
        comments: it.comments,
        plays: null,
        thumb: it.thumbUrl ? `/api/radar/ig-references/media?url=${encodeURIComponent(it.thumbUrl)}` : "",
        full: it.mediaUrl ? `/api/radar/ig-references/media?url=${encodeURIComponent(it.mediaUrl)}` : "",
        permalink: it.permalink,
        source: "archive",
      }));
      for (const p of mapped) postCacheRef.current.set(p.code, p);
      setSavedPosts(mapped);
      fetchedSavedRef.current = true;
    } finally {
      setLoadingExtra(false);
    }
  }, []);

  const loadTrendSource = useCallback(async (uname?: string) => {
    setLoadingExtra(true);
    try {
      const qs = new URLSearchParams({ sort: "trending" });
      if (uname?.trim()) qs.set("username", uname.trim());
      const res = await fetch(`/api/radar/ig-references?${qs.toString()}`, { cache: "no-store" });
      if (!res.ok) return;
      const json = (await res.json()) as {
        posts?: Array<ArchivePost & { accountLabel?: string }>;
      };
      const mapped: ArchivePost[] = (json.posts ?? []).map((p) => ({
        ...p,
        title: `${p.accountLabel || ""} · ${p.title}`,
        thumb: p.thumb ? `/api/radar/ig-references/media?url=${encodeURIComponent(p.thumb)}` : "",
        full: p.full ? `/api/radar/ig-references/media?url=${encodeURIComponent(p.full)}` : "",
      }));
      for (const p of mapped) postCacheRef.current.set(p.code, p);
      setTrendPosts(mapped);
      fetchedTrendRef.current = true;
    } finally {
      setLoadingExtra(false);
    }
  }, []);

  useEffect(() => {
    if (!open) return;
    if (!fetchedRef.current) {
      void loadFeed(false);
    }
    if (sourceTab === "koleksi" && !fetchedSavedRef.current) {
      void loadSavedSource();
    }
    if (sourceTab === "tren_ig" && !fetchedTrendRef.current) {
      void loadTrendSource(trendUsername);
    }
    const timer = window.setTimeout(() => searchRef.current?.focus(), 60);
    return () => window.clearTimeout(timer);
  }, [open, loadFeed, sourceTab, loadSavedSource, loadTrendSource, trendUsername]);

  useEffect(() => {
    if (!open) {
      setSortOpen(false);
      return;
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        if (sortOpen) {
          setSortOpen(false);
        } else {
          onClose();
        }
      }
    };
    const onDocDown = (e: MouseEvent) => {
      if (sortOpen && sortRef.current && !sortRef.current.contains(e.target as Node)) {
        setSortOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown, true);
    document.addEventListener("mousedown", onDocDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown, true);
      document.removeEventListener("mousedown", onDocDown);
    };
  }, [open, onClose, sortOpen]);

  const selectedSet = useMemo(() => new Set(selectedCodes), [selectedCodes]);
  const pastedCode = useMemo(() => extractIgCode(query), [query]);

  const activeList = useMemo(() => {
    if (sourceTab === "koleksi") return savedPosts;
    if (sourceTab === "tren_ig") return trendPosts;
    return posts;
  }, [sourceTab, posts, savedPosts, trendPosts]);

  const filteredPosts = useMemo(() => {
    const q = query.trim().toLowerCase();
    const targetCode = pastedCode?.toLowerCase() ?? null;

    const list = activeList.filter((post) => {
      if (filter === "reel" && post.mediaType !== "reel") return false;
      if (filter === "feed" && post.mediaType === "reel") return false;
      if (!q) return true;
      if (targetCode) return post.code.toLowerCase() === targetCode;
      return (
        post.title.toLowerCase().includes(q) ||
        post.caption.toLowerCase().includes(q) ||
        post.code.toLowerCase().includes(q)
      );
    });

    const sorted = [...list];
    sorted.sort((a, b) => {
      if (sort === "likes") return (b.likes || 0) - (a.likes || 0);
      if (sort === "comments") return (b.comments || 0) - (a.comments || 0);
      return (b.date || "").localeCompare(a.date || "");
    });
    return sorted;
  }, [activeList, filter, query, pastedCode, sort]);

  const togglePost = useCallback(
    (post: ArchivePost) => {
      postCacheRef.current.set(post.code, post);
      const nextCodes = new Set(selectedCodesRef.current);
      if (nextCodes.has(post.code)) {
        nextCodes.delete(post.code);
      } else {
        nextCodes.add(post.code);
      }
      const nextArr = Array.from(nextCodes);
      selectedCodesRef.current = nextArr;
      const nextPosts: ArchivePost[] = [];
      for (const code of nextArr) {
        const found = postCacheRef.current.get(code);
        if (found) nextPosts.push(found);
      }
      onChangeSelected(nextPosts);
    },
    [onChangeSelected],
  );

  const clearSelection = useCallback(() => {
    selectedCodesRef.current = [];
    onChangeSelected([]);
  }, [onChangeSelected]);

  const markThumbBroken = useCallback((code: string) => {
    setBrokenThumbs((prev) => (prev[code] ? prev : { ...prev, [code]: true }));
  }, []);

  const recordRatio = useCallback((code: string, naturalW: number, naturalH: number) => {
    if (!naturalW || !naturalH) return;
    // Clamp ratio safely between 9:16 (0.5625) and 16:10 (1.6) so extreme assets stay balanced
    const raw = naturalW / naturalH;
    const clamped = Math.max(0.5625, Math.min(1.6, raw));
    const ratioStr = `${Math.round(clamped * 100)} / 100`;
    setRatios((prev) => (prev[code] === ratioStr ? prev : { ...prev, [code]: ratioStr }));
  }, []);

  const countReel = useMemo(() => posts.filter((p) => p.mediaType === "reel").length, [posts]);
  const countFeed = useMemo(() => posts.filter((p) => p.mediaType !== "reel").length, [posts]);

  // Round-robin into balanced masonry columns so Terbaru/Suka/Komentar order stays left-to-right
  const columns = useMemo(() => {
    const cols: ArchivePost[][] = Array.from({ length: colCount }, () => []);
    filteredPosts.forEach((post, idx) => {
      cols[idx % colCount].push(post);
    });
    return cols;
  }, [filteredPosts, colCount]);

  if (!open || !mounted) return null;

  // Render via portal so parent composer transforms/animations never clip the backdrop
  return createPortal(
    <div
      className="fixed inset-0 z-[90] flex items-end justify-center px-2.5 pb-[calc(82px+env(safe-area-inset-bottom))] pt-4 sm:items-center sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-label="Pilih Postingan Instagram"
    >
      {/* Floating dialog shell with portal-safe solid scrim (no backdrop-blur) */}
      <div
        aria-hidden="true"
        onClick={onClose}
        className="ai-backdrop-in fixed inset-0 bg-[#141414]/45"
      />

      {/* Spacious clean modal panel (Light Mode GSM v1.0) */}
      <div className="ai-modal-in relative z-10 flex h-[min(calc(100dvh-110px),740px)] w-full max-w-[960px] flex-col overflow-hidden rounded-[24px] border border-[#EAE6E0] bg-white text-[#141414] shadow-2xl sm:h-[min(86dvh,760px)]">
        {/* Header */}
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-[#EAE6E0] bg-[#FCFBF9] px-4 py-3 sm:px-5">
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <h3 className="truncate text-sm font-semibold text-[#141414]">
              Pilih Konteks Instagram
            </h3>
            <div className="inline-flex rounded-full border border-[#EAE6E0] bg-[#F7F5F2] p-0.5">
              {(
                [
                  { id: "surabaya", label: "@surabaya" },
                  { id: "koleksi", label: "Koleksi", Icon: Bookmark },
                  { id: "tren_ig", label: "Tren IG Lain", Icon: Flame },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setSourceTab(tab.id)}
                  className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold cursor-pointer ${
                    sourceTab === tab.id ? "bg-[#141414] text-white" : "text-[#5C5752] hover:text-[#141414]"
                  }`}
                >
                  {"Icon" in tab ? <tab.Icon className="h-3 w-3" /> : null}
                  <span>{tab.label}</span>
                </button>
              ))}
            </div>
            <span
              className={`shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-semibold tabular-nums ${
                selectedCodes.length > 0
                  ? "bg-[#FEF6E4] text-[#8E1E24]"
                  : "bg-[#EAE6E0] text-[#5C5752]"
              }`}
            >
              {selectedCodes.length} dipilih
            </span>
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              disabled={loading || refreshing || loadingExtra}
              onClick={() => {
                if (sourceTab === "koleksi") void loadSavedSource();
                else if (sourceTab === "tren_ig") void loadTrendSource(trendUsername);
                else void loadFeed(true);
              }}
              aria-label="Muat ulang daftar"
              title="Muat ulang"
              className="ai-btn-press inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg border border-[#EAE6E0] bg-white text-[#5C5752] hover:border-[#BE2930]/40 hover:text-[#141414] disabled:opacity-50"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${refreshing || loadingExtra ? "animate-spin text-[#BE2930]" : ""}`}
                aria-hidden="true"
              />
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Tutup"
              className="ai-btn-press inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg border border-[#EAE6E0] bg-white text-[#5C5752] hover:border-[#BE2930]/40 hover:text-[#141414]"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Search + Filter/Sort bar */}
        <div className="shrink-0 space-y-2.5 border-b border-[#EAE6E0] bg-[#FCFBF9] px-4 py-3 sm:flex sm:items-center sm:gap-3 sm:space-y-0 sm:px-5">
          {sourceTab === "tren_ig" ? (
            <div className="flex items-center gap-1.5 sm:w-52">
              <input
                type="text"
                value={trendUsername}
                onChange={(e) => setTrendUsername(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    void loadTrendSource(trendUsername);
                  }
                }}
                placeholder="Akun @username..."
                className="h-9 w-full rounded-xl border border-[#EAE6E0] bg-white px-3 text-xs text-[#141414] placeholder:text-[#8E877E] focus:border-[#BE2930] focus:outline-none"
              />
            </div>
          ) : null}
          <div className="relative min-w-0 flex-1">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#5C5752]"
              aria-hidden="true"
            />
            <input
              ref={searchRef}
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Cari judul atau tempel link IG..."
              className="h-9 w-full rounded-xl border border-[#EAE6E0] bg-white pl-9 pr-8 text-xs text-[#141414] placeholder:text-[#8E877E] focus:border-[#BE2930] focus:outline-none"
            />
            {query ? (
              <button
                type="button"
                onClick={() => setQuery("")}
                aria-label="Hapus pencarian"
                className="ai-btn-press absolute right-1.5 top-1/2 inline-flex h-6 w-6 -translate-y-1/2 cursor-pointer items-center justify-center rounded-md text-[#5C5752] hover:bg-[#F7F5F2] hover:text-[#141414]"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            ) : null}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 sm:shrink-0">
            <div className="flex items-center gap-1" role="group" aria-label="Filter tipe media">
              {(
                [
                  { id: "all", label: `Semua`, count: activeList.length },
                  { id: "reel", label: `Reels`, count: activeList.filter((p) => p.mediaType === "reel").length },
                  { id: "feed", label: `Feed`, count: activeList.filter((p) => p.mediaType !== "reel").length },
                ] as const
              ).map((item) => {
                const active = filter === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setFilter(item.id)}
                    className={`ai-btn-press inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-3 py-1 text-[11px] font-medium whitespace-nowrap ${
                      active
                        ? "border-[#BE2930] bg-[#FCECEC] text-[#8E1E24]"
                        : "border-[#EAE6E0] bg-white text-[#5C5752] hover:text-[#141414]"
                    }`}
                  >
                    <span>{item.label}</span>
                    {activeList.length > 0 ? (
                      <span className="tabular-nums opacity-70">{item.count}</span>
                    ) : null}
                  </button>
                );
              })}
            </div>

            <div ref={sortRef} className="relative">
              <button
                type="button"
                aria-haspopup="listbox"
                aria-expanded={sortOpen}
                aria-label="Urutkan postingan"
                onClick={() => setSortOpen((v) => !v)}
                className="ai-btn-press inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-[#EAE6E0] bg-white px-2.5 text-[11px] font-medium text-[#141414] hover:border-[#BE2930]/40 focus:border-[#BE2930] focus:outline-none"
              >
                <span className="whitespace-nowrap">
                  {SORT_OPTIONS.find((o) => o.value === sort)?.label ?? "Terbaru"}
                </span>
                <ChevronDown
                  className={`h-3.5 w-3.5 text-[#5C5752] transition-transform ${sortOpen ? "rotate-180" : ""}`}
                  aria-hidden="true"
                />
              </button>
              {sortOpen ? (
                <div
                  role="listbox"
                  aria-label="Urutkan postingan"
                  className="ai-popover-up-right absolute right-0 top-9 z-30 min-w-[164px] rounded-xl border border-[#EAE6E0] bg-white p-1 shadow-xl"
                >
                  {SORT_OPTIONS.map((opt) => {
                    const active = sort === opt.value;
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        role="option"
                        aria-selected={active}
                        onClick={() => {
                          setSort(opt.value);
                          setSortOpen(false);
                        }}
                        className={`flex w-full cursor-pointer items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left text-[11px] font-medium transition-colors ${
                          active
                            ? "bg-[#FCECEC] text-[#8E1E24]"
                            : "text-[#5C5752] hover:bg-[#F7F5F2] hover:text-[#141414]"
                        }`}
                      >
                        <span className="whitespace-nowrap">{opt.label}</span>
                        {active ? <Check className="h-3 w-3 shrink-0 text-[#BE2930]" /> : null}
                      </button>
                    );
                  })}
                </div>
              ) : null}
            </div>
          </div>
        </div>

        {/* Scrollable post grid — Light Mode */}
        <div className="ai-dark-scroll min-h-0 flex-1 overflow-y-auto bg-[#F7F5F2] p-4 sm:p-5">
          {loading || loadingExtra ? (
            <div className="flex flex-col items-center justify-center gap-2 py-20 text-xs text-[#5C5752]">
              <Loader2 className="h-5 w-5 animate-spin text-[#BE2930]" aria-hidden="true" />
              <span>Memuat konten Instagram...</span>
            </div>
          ) : error && sourceTab === "surabaya" ? (
            <div className="mx-auto my-10 flex max-w-md flex-col items-center justify-center gap-3 rounded-2xl border border-[#BE2930]/35 bg-[#FCECEC] px-6 py-10 text-center">
              <p className="text-xs text-[#141414]">{error}</p>
              <button
                type="button"
                onClick={() => void loadFeed(true)}
                className="ai-btn-press inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[#BE2930]/40 bg-white px-3.5 py-1.5 text-[11px] font-semibold text-[#8E1E24] hover:bg-[#F7F5F2]"
              >
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                Coba lagi
              </button>
            </div>
          ) : filteredPosts.length === 0 ? (
            <div className="flex flex-col items-center justify-center gap-1.5 py-20 text-center">
              <ImageIcon className="h-7 w-7 text-[#8E877E]" aria-hidden="true" />
              <p className="text-xs font-medium text-[#141414]">Konten tidak ditemukan</p>
              <p className="text-[11px] text-[#5C5752]">
                {pastedCode
                  ? `Kode ${pastedCode} belum tersedia di daftar.`
                  : "Coba ubah kata kunci, filter, atau sumber referensi."}
              </p>
            </div>
          ) : (
            <div className="flex items-start gap-3.5">
              {columns.map((colPosts, colIdx) => (
                <div key={colIdx} className="flex min-w-0 flex-1 flex-col gap-3.5">
                  {colPosts.map((post) => {
                    const isSelected = selectedSet.has(post.code);
                    const { text: badgeText, Icon: BadgeIcon } = mediaLabel(post.mediaType);
                    const thumbSrc = post.thumb || post.full;
                    const showFallback = !thumbSrc || brokenThumbs[post.code];
                    const aspectRatio = ratios[post.code] ?? defaultAspectRatio(post.mediaType);

                    return (
                      <button
                        key={post.code}
                        type="button"
                        onClick={() => togglePost(post)}
                        aria-pressed={isSelected}
                        className={`ai-btn-press group flex w-full min-w-0 cursor-pointer flex-col overflow-hidden rounded-2xl border text-left transition-colors ${
                          isSelected
                            ? "border-[#BE2930] bg-[#FCECEC]/45"
                            : "border-[#EAE6E0] bg-white hover:border-[#BE2930]/40"
                        }`}
                      >
                        <div
                          className="relative w-full shrink-0 overflow-hidden bg-[#141414]"
                          style={{ aspectRatio }}
                        >
                          {showFallback ? (
                            <div className="flex h-full w-full items-center justify-center text-[#8E877E]">
                              <ImageIcon className="h-8 w-8" aria-hidden="true" />
                            </div>
                          ) : (
                            <img
                              src={thumbSrc}
                              alt={post.title || `Postingan ${post.code}`}
                              loading="lazy"
                              onError={() => markThumbBroken(post.code)}
                              onLoad={(e) => {
                                const img = e.currentTarget;
                                recordRatio(post.code, img.naturalWidth, img.naturalHeight);
                              }}
                              className="h-full w-full object-cover transition-transform duration-300 ease-out group-hover:scale-[1.03]"
                            />
                          )}

                          <span className="pointer-events-none absolute left-2.5 top-2.5 inline-flex items-center gap-1 rounded-full border border-white/15 bg-[#141414] px-2.5 py-0.5 text-[10.5px] font-semibold text-white">
                            <BadgeIcon className="h-3 w-3 text-[#F6BA42]" aria-hidden="true" />
                            {badgeText}
                          </span>

                          <span
                            aria-hidden="true"
                            className={`pointer-events-none absolute right-2.5 top-2.5 inline-flex h-6 w-6 items-center justify-center rounded-full border transition-colors ${
                              isSelected
                                ? "border-[#BE2930] bg-[#BE2930] text-white"
                                : "border-white/45 bg-[#141414]/75 text-transparent group-hover:border-[#BE2930]"
                            }`}
                          >
                            <Check className="h-3.5 w-3.5 stroke-[3]" />
                          </span>
                        </div>

                        <div className="flex min-w-0 flex-1 flex-col gap-1.5 p-3">
                          <p className="line-clamp-2 text-[12.5px] font-semibold leading-snug text-[#141414]">
                            {post.title || `Unggahan ${post.code}`}
                          </p>
                          <p className="line-clamp-2 text-[11px] leading-relaxed text-[#5C5752]">
                            {post.caption || "Tanpa keterangan."}
                          </p>
                          <div className="flex items-center gap-3 pt-1 text-[10.5px] tabular-nums text-[#5C5752]">
                            <span className="truncate">{formatShortDateId(post.date)}</span>
                            <span className="inline-flex shrink-0 items-center gap-1">
                              <Heart className="h-3 w-3 text-[#BE2930]" aria-hidden="true" />
                              {formatIdNumber(post.likes || 0)}
                            </span>
                            <span className="inline-flex shrink-0 items-center gap-1">
                              <MessageCircle className="h-3 w-3 text-[#5C5752]" aria-hidden="true" />
                              {formatIdNumber(post.comments || 0)}
                            </span>
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Sticky footer */}
        <div className="flex shrink-0 items-center justify-between gap-2 border-t border-[#EAE6E0] bg-white px-4 py-3 sm:px-5">
          {selectedCodes.length > 0 ? (
            <button
              type="button"
              onClick={clearSelection}
              className="ai-btn-press cursor-pointer rounded-lg px-2 py-1 text-xs font-medium text-[#BE2930] hover:bg-[#FCECEC]"
            >
              Hapus semua pilihan
            </button>
          ) : (
            <span className="text-xs tabular-nums text-[#5C5752]">
              {filteredPosts.length} konten ditampilkan
            </span>
          )}

          <button
            type="button"
            onClick={onClose}
            className="ai-btn-press cursor-pointer rounded-xl bg-[#141414] px-4 py-2 text-xs font-semibold text-white hover:bg-[#333333]"
          >
            {selectedCodes.length > 0
              ? `Gunakan (${selectedCodes.length})`
              : "Selesai"}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
