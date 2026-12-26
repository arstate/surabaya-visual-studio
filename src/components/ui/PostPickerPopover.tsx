"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  Check,
  ChevronDown,
  Film,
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

  useEffect(() => {
    if (!open) return;
    if (!fetchedRef.current) {
      void loadFeed(false);
    }
    const timer = window.setTimeout(() => searchRef.current?.focus(), 60);
    return () => window.clearTimeout(timer);
  }, [open, loadFeed]);

  useEffect(() => {
    if (!open) {
      setSortOpen(false);
      return;
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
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
    window.addEventListener("keydown", onKeyDown);
    document.addEventListener("mousedown", onDocDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("mousedown", onDocDown);
    };
  }, [open, onClose, sortOpen]);

  const selectedSet = useMemo(() => new Set(selectedCodes), [selectedCodes]);
  const pastedCode = useMemo(() => extractIgCode(query), [query]);

  const filteredPosts = useMemo(() => {
    const q = query.trim().toLowerCase();
    const targetCode = pastedCode?.toLowerCase() ?? null;

    const list = posts.filter((post) => {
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
  }, [posts, filter, query, pastedCode, sort]);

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
      for (const p of posts) {
        postCacheRef.current.set(p.code, p);
      }
      const nextPosts: ArchivePost[] = [];
      for (const code of nextArr) {
        const found = postCacheRef.current.get(code);
        if (found) nextPosts.push(found);
      }
      onChangeSelected(nextPosts);
    },
    [posts, onChangeSelected],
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
      {/* Solid full-viewport backdrop */}
      <div
        aria-hidden="true"
        onClick={onClose}
        className="fixed inset-0 bg-black/75 backdrop-blur-xs"
      />

      {/* Spacious clean modal panel */}
      <div className="ai-modal-in relative z-10 flex h-[min(calc(100dvh-110px),740px)] w-full max-w-[960px] flex-col overflow-hidden rounded-2xl border border-[#34302A] bg-[#141414] text-[#F4F1EC] shadow-[0_32px_90px_-18px_rgba(0,0,0,0.95)] ring-1 ring-white/5 sm:h-[min(86dvh,760px)]">
        {/* Header */}
        <div className="flex shrink-0 items-center justify-between gap-3 border-b border-[#282521] bg-[#161513] px-4 py-3 sm:px-5">
          <div className="flex min-w-0 items-center gap-2.5">
            <h3 className="truncate text-sm font-semibold text-[#F4F1EC]">
              <span className="sm:hidden">Pilih Postingan</span>
              <span className="hidden sm:inline">Pilih Postingan @surabaya</span>
            </h3>
            <span
              className={`shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-semibold tabular-nums ${
                selectedCodes.length > 0
                  ? "bg-[#F6BA42]/20 text-[#F6BA42]"
                  : "bg-[#26231F] text-[#9E988F]"
              }`}
            >
              {selectedCodes.length} dipilih
            </span>
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              disabled={loading || refreshing}
              onClick={() => void loadFeed(true)}
              aria-label="Muat ulang daftar postingan"
              title="Muat ulang dari feed"
              className="ai-btn-press inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg border border-[#2C2925] bg-[#1B1917] text-[#B8B2A9] hover:border-[#4A463F] hover:text-[#F4F1EC] disabled:opacity-50"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${refreshing ? "animate-spin text-[#F6BA42]" : ""}`}
                aria-hidden="true"
              />
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Tutup"
              className="ai-btn-press inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg border border-[#2C2925] bg-[#1B1917] text-[#B8B2A9] hover:border-[#4A463F] hover:text-[#F4F1EC]"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Search + Filter/Sort bar */}
        <div className="shrink-0 space-y-2.5 border-b border-[#282521] bg-[#161513] px-4 py-3 sm:flex sm:items-center sm:gap-3 sm:space-y-0 sm:px-5">
          <div className="relative min-w-0 flex-1">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#9E988F]"
              aria-hidden="true"
            />
            <input
              ref={searchRef}
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Cari judul atau tempel link IG..."
              className="h-9 w-full rounded-xl border border-[#2C2A26] bg-[#111110] pl-9 pr-8 text-xs text-[#F4F1EC] placeholder:text-[#7D776F] focus:border-[#F6BA42]/65 focus:outline-none"
            />
            {query ? (
              <button
                type="button"
                onClick={() => setQuery("")}
                aria-label="Hapus pencarian"
                className="ai-btn-press absolute right-1.5 top-1/2 inline-flex h-6 w-6 -translate-y-1/2 cursor-pointer items-center justify-center rounded-md text-[#9E988F] hover:bg-[#2C2A26] hover:text-[#F4F1EC]"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            ) : null}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 sm:shrink-0">
            <div className="flex items-center gap-1" role="group" aria-label="Filter tipe media">
              {(
                [
                  { id: "all", label: `Semua`, count: posts.length },
                  { id: "reel", label: `Reels`, count: countReel },
                  { id: "feed", label: `Feed`, count: countFeed },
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
                        ? "border-[#F6BA42]/65 bg-[#F6BA42]/16 text-[#F6BA42]"
                        : "border-[#2C2A26] bg-[#111110] text-[#A8A39B] hover:border-[#3D3933] hover:text-[#F4F1EC]"
                    }`}
                  >
                    <span>{item.label}</span>
                    {posts.length > 0 ? (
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
                className="ai-btn-press inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-[#2C2A26] bg-[#111110] px-2.5 text-[11px] font-medium text-[#D8D3CA] hover:border-[#4A463F] hover:text-[#F4F1EC] focus:border-[#F6BA42]/65 focus:outline-none"
              >
                <span className="whitespace-nowrap">
                  {SORT_OPTIONS.find((o) => o.value === sort)?.label ?? "Terbaru"}
                </span>
                <ChevronDown
                  className={`h-3.5 w-3.5 text-[#9E988F] transition-transform ${sortOpen ? "rotate-180" : ""}`}
                  aria-hidden="true"
                />
              </button>
              {sortOpen ? (
                <div
                  role="listbox"
                  aria-label="Urutkan postingan"
                  className="ai-popover-up-right absolute right-0 top-9 z-30 min-w-[164px] rounded-xl border border-[#34302A] bg-[#191815] p-1 shadow-[0_18px_40px_-12px_rgba(0,0,0,0.85)]"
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
                            ? "bg-[#F6BA42]/16 text-[#F6BA42]"
                            : "text-[#D8D3CA] hover:bg-[#26231F] hover:text-[#F4F1EC]"
                        }`}
                      >
                        <span className="whitespace-nowrap">{opt.label}</span>
                        {active ? <Check className="h-3 w-3 shrink-0 text-[#F6BA42]" /> : null}
                      </button>
                    );
                  })}
                </div>
              ) : null}
            </div>
          </div>
        </div>

        {/* Scrollable post grid — solid dark background, true post aspect ratio */}
        <div className="ai-dark-scroll min-h-0 flex-1 overflow-y-auto bg-[#121211] p-4 sm:p-5">
          {loading ? (
            <div className="flex flex-col items-center justify-center gap-2 py-20 text-xs text-[#9E988F]">
              <Loader2 className="h-5 w-5 animate-spin text-[#F6BA42]" aria-hidden="true" />
              <span>Memuat postingan @surabaya...</span>
            </div>
          ) : error ? (
            <div className="mx-auto my-10 flex max-w-md flex-col items-center justify-center gap-3 rounded-2xl border border-[#BE2930]/40 bg-[#BE2930]/10 px-6 py-10 text-center">
              <p className="text-xs text-[#F4F1EC]">{error}</p>
              <button
                type="button"
                onClick={() => void loadFeed(true)}
                className="ai-btn-press inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[#BE2930]/60 bg-[#BE2930]/20 px-3.5 py-1.5 text-[11px] font-semibold text-[#F4F1EC] hover:bg-[#BE2930]/35"
              >
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                Coba lagi
              </button>
            </div>
          ) : filteredPosts.length === 0 ? (
            <div className="flex flex-col items-center justify-center gap-1.5 py-20 text-center">
              <ImageIcon className="h-7 w-7 text-[#5C5752]" aria-hidden="true" />
              <p className="text-xs font-medium text-[#D8D3CA]">Postingan tidak ditemukan</p>
              <p className="text-[11px] text-[#9E988F]">
                {pastedCode
                  ? `Kode ${pastedCode} belum tersedia di daftar.`
                  : "Coba ubah kata kunci atau filter."}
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
                            ? "border-[#F6BA42] bg-[#1D1B15] ring-1 ring-[#F6BA42]/75"
                            : "border-[#2A2723] bg-[#171614] hover:border-[#423E37] hover:bg-[#1C1A17]"
                        }`}
                      >
                        {/* Thumbnail following the post's real aspect ratio */}
                        <div
                          className="relative w-full shrink-0 overflow-hidden bg-[#1D1B18]"
                          style={{ aspectRatio }}
                        >
                          {showFallback ? (
                            <div className="flex h-full w-full items-center justify-center text-[#5C5752]">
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

                          {/* Media badge */}
                          <span className="pointer-events-none absolute left-2.5 top-2.5 inline-flex items-center gap-1 rounded-lg border border-white/10 bg-[#141414]/88 px-2 py-0.5 text-[10.5px] font-semibold text-[#F4F1EC] backdrop-blur-xs">
                            <BadgeIcon className="h-3 w-3 text-[#F6BA42]" aria-hidden="true" />
                            {badgeText}
                          </span>

                          {/* Selection indicator */}
                          <span
                            aria-hidden="true"
                            className={`pointer-events-none absolute right-2.5 top-2.5 inline-flex h-6 w-6 items-center justify-center rounded-full border transition-colors ${
                              isSelected
                                ? "border-[#F6BA42] bg-[#F6BA42] text-[#141414]"
                                : "border-white/45 bg-[#141414]/75 text-transparent group-hover:border-[#F6BA42]/80"
                            }`}
                          >
                            <Check className="h-3.5 w-3.5 stroke-[3]" />
                          </span>
                        </div>

                        {/* Text content */}
                        <div className="flex min-w-0 flex-1 flex-col gap-1.5 p-3">
                          <p className="line-clamp-2 text-[12.5px] font-semibold leading-snug text-[#F4F1EC]">
                            {post.title || `Unggahan ${post.code}`}
                          </p>
                          <p className="line-clamp-2 text-[11px] leading-relaxed text-[#A8A39B]">
                            {post.caption || "Tanpa keterangan."}
                          </p>
                          <div
                        className="flex items-center gap-3 pt-1 text-[10.5px] tabular-nums text-[#8E8880]"
                      >
                            <span className="truncate">{formatShortDateId(post.date)}</span>
                            <span className="inline-flex shrink-0 items-center gap-1">
                              <Heart className="h-3 w-3 text-[#BE2930]" aria-hidden="true" />
                              {formatIdNumber(post.likes || 0)}
                            </span>
                            <span className="inline-flex shrink-0 items-center gap-1">
                              <MessageCircle className="h-3 w-3 text-[#9E988F]" aria-hidden="true" />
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
        <div className="flex shrink-0 items-center justify-between gap-2 border-t border-[#282521] bg-[#161513] px-4 py-3 sm:px-5">
          {selectedCodes.length > 0 ? (
            <button
              type="button"
              onClick={clearSelection}
              className="ai-btn-press cursor-pointer rounded-lg px-2 py-1 text-xs font-medium text-[#EF844F] hover:bg-[#BE2930]/20"
            >
              Hapus semua pilihan
            </button>
          ) : (
            <span className="text-xs tabular-nums text-[#9E988F]">
              {filteredPosts.length} unggahan ditampilkan
            </span>
          )}

          <button
            type="button"
            onClick={onClose}
            className="ai-btn-press cursor-pointer rounded-xl bg-[#F6BA42] px-4 py-2 text-xs font-semibold text-[#141414] hover:bg-[#f7c55e]"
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
