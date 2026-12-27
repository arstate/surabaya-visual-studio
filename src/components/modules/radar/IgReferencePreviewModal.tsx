"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import {
  ArrowRight,
  Bookmark,
  Check,
  ChevronLeft,
  ChevronRight,
  Download,
  ExternalLink,
  Film,
  FolderPlus,
  Loader2,
  Sparkles,
  X,
} from "lucide-react";
import { formatIdNumber, formatShortDateId, safeExternalUrl } from "@/lib/format";
import type { IgRefPost } from "@/lib/ig-references";
import type { SavedCollection } from "@/lib/db/saved-refs";

export function proxyIgMediaUrl(url: string): string {
  if (!url) return "";
  if (url.startsWith("/") || url.startsWith("data:") || url.startsWith("blob:")) return url;
  return `/api/radar/ig-references/media?url=${encodeURIComponent(url)}`;
}

interface IgReferencePreviewModalProps {
  post: IgRefPost | null;
  collections: SavedCollection[];
  onClose: () => void;
  onSaveToCollection: (collectionId: string, post: IgRefPost) => Promise<void>;
  onCreateCollection: (name: string) => Promise<SavedCollection | null>;
  onGenerateFreshIdea: (post: IgRefPost) => void;
  onSendToBrief: (text: string) => void;
}

export function IgReferencePreviewModal({
  post,
  collections,
  onClose,
  onSaveToCollection,
  onCreateCollection,
  onGenerateFreshIdea,
  onSendToBrief,
}: IgReferencePreviewModalProps) {
  const [mounted, setMounted] = useState(false);
  const [slideIdx, setSlideIdx] = useState(0);
  const [downloading, setDownloading] = useState(false);
  const [downloadErr, setDownloadErr] = useState("");
  const [selectedColId, setSelectedColId] = useState("");
  const [newColName, setNewColName] = useState("");
  const [creatingCol, setCreatingCol] = useState(false);
  const [savingRef, setSavingRef] = useState(false);
  const [savedNotice, setSavedNotice] = useState("");

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    setSlideIdx(0);
    setDownloadErr("");
    setSavedNotice("");
    if (collections.length > 0 && !selectedColId) {
      setSelectedColId(collections[0].id);
    }
  }, [post, collections, selectedColId]);

  useEffect(() => {
    if (!post) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      if (e.key === "ArrowLeft") setSlideIdx((i) => Math.max(0, i - 1));
      if (e.key === "ArrowRight") setSlideIdx((i) => Math.min(Math.max(0, (post.slides?.length || 1) - 1), i + 1));
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [post, onClose]);

  if (!post || !mounted) return null;

  const slides = post.slides && post.slides.length > 0
    ? post.slides
    : [{ id: post.code, mediaType: (post.mediaType === "reel" ? "video" : "image") as "image" | "video", url: post.full || post.thumb, thumbUrl: post.thumb }];

  const safeIdx = Math.min(slideIdx, Math.max(0, slides.length - 1));
  const currentSlide = slides[safeIdx];
  const isMultiOrMotion = post.mediaType === "carousel" || slides.length > 1 || post.hasMotionSlide;
  const canPlayCurrentVideo = currentSlide.mediaType === "video" && currentSlide.url && currentSlide.url !== currentSlide.thumbUrl;
  const safePermalink = safeExternalUrl(post.permalink);

  const downloadLabel = isMultiOrMotion
    ? `Unduh ZIP (${slides.length} slide)`
    : currentSlide.mediaType === "video" && canPlayCurrentVideo
      ? "Unduh Video (MP4)"
      : currentSlide.mediaType === "video"
        ? "Unduh Cover (JPG)"
        : "Unduh Foto (JPG)";

  const handleDownload = async () => {
    setDownloading(true);
    setDownloadErr("");
    try {
      const payloadSlides = slides.map((s) => ({
        mediaType: s.mediaType === "video" && s.url !== s.thumbUrl ? "video" : "image",
        url: s.url || s.thumbUrl,
      }));
      const res = await fetch("/api/radar/ig-references/download", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          code: post.code,
          username: post.username,
          title: post.title,
          caption: post.caption,
          mediaType: isMultiOrMotion ? "carousel" : post.mediaType,
          slides: payloadSlides,
        }),
      });
      if (!res.ok) {
        const j = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(j.error || "Gagal mengunduh konten.");
      }
      const blob = await res.blob();
      const disp = res.headers.get("content-disposition") || "";
      const match = disp.match(/filename="([^"]+)"/);
      const filename = match?.[1] || `${post.username}-${post.code}.${isMultiOrMotion ? "zip" : "jpg"}`;
      const a = document.createElement("a");
      const objUrl = URL.createObjectURL(blob);
      a.href = objUrl;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(objUrl);
    } catch (e) {
      setDownloadErr(e instanceof Error ? e.message : "Gagal mengunduh media.");
    } finally {
      setDownloading(false);
    }
  };

  const handleCreateCol = async () => {
    if (newColName.trim().length < 2) return;
    setCreatingCol(true);
    try {
      const created = await onCreateCollection(newColName.trim());
      if (created) {
        setSelectedColId(created.id);
        setNewColName("");
      }
    } finally {
      setCreatingCol(false);
    }
  };

  const handleSave = async () => {
    const targetCol = selectedColId || collections[0]?.id || "col-referensi-visual";
    setSavingRef(true);
    setSavedNotice("");
    try {
      await onSaveToCollection(targetCol, post);
      const colName = collections.find((c) => c.id === targetCol)?.name || "Koleksi";
      setSavedNotice(`Tersimpan ke "${colName}"`);
    } finally {
      setSavingRef(false);
    }
  };

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Pratinjau ${post.title}`}
      className="fixed inset-0 z-[125] flex items-center justify-center bg-black/65 p-3 sm:p-5 backdrop-blur-[2px]"
      onClick={onClose}
    >
      <div
        className="flex max-h-[92vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-[#EAE6E0] bg-white shadow-2xl lg:flex-row"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Left: Live Media Stage (Carousel Slider / Video Player) */}
        <div className="relative flex min-h-[340px] flex-1 flex-col items-center justify-center bg-[#141414] p-4 lg:min-h-[540px]">
          <div
            className={`relative flex w-full max-w-[420px] items-center justify-center overflow-hidden rounded-xl bg-black ${
              post.aspectRatio === "9:16" ? "aspect-[9/16] max-h-[72vh]" : "aspect-[4/5] max-h-[72vh]"
            }`}
          >
            {canPlayCurrentVideo ? (
              <video
                key={currentSlide.id}
                src={proxyIgMediaUrl(currentSlide.url)}
                poster={proxyIgMediaUrl(currentSlide.thumbUrl)}
                controls
                playsInline
                className="h-full w-full object-contain"
              />
            ) : (
              <img
                key={currentSlide.id}
                src={proxyIgMediaUrl(currentSlide.url || currentSlide.thumbUrl)}
                alt={post.title}
                className="h-full w-full object-contain"
              />
            )}

            {currentSlide.mediaType === "video" && !canPlayCurrentVideo ? (
              <div className="pointer-events-none absolute inset-x-3 bottom-3 rounded-xl bg-black/75 px-3 py-2 text-[11px] text-white backdrop-blur-xs">
                <span className="inline-flex items-center gap-1.5 font-semibold text-[#F6BA42]">
                  <Film className="h-3.5 w-3.5" />
                  <span>Video Reels IG</span>
                </span>
                <p className="mt-0.5 text-[10.5px] text-white/80">
                  Meta API hanya menyediakan poster untuk Reels akun eksternal. Klik &ldquo;Buka di IG&rdquo; untuk putar penuh.
                </p>
              </div>
            ) : null}

            {slides.length > 1 ? (
              <>
                <span className="absolute left-3 top-3 rounded-full bg-black/70 px-2.5 py-1 font-mono text-[11px] font-bold text-white">
                  {safeIdx + 1} / {slides.length}
                </span>
                <button
                  type="button"
                  disabled={safeIdx === 0}
                  onClick={() => setSlideIdx((i) => Math.max(0, i - 1))}
                  aria-label="Slide sebelumnya"
                  className="absolute left-2.5 top-1/2 -translate-y-1/2 inline-flex h-9 w-9 items-center justify-center rounded-full bg-black/65 text-white hover:bg-black disabled:opacity-30 cursor-pointer"
                >
                  <ChevronLeft className="h-5 w-5" />
                </button>
                <button
                  type="button"
                  disabled={safeIdx === slides.length - 1}
                  onClick={() => setSlideIdx((i) => Math.min(slides.length - 1, i + 1))}
                  aria-label="Slide berikutnya"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 inline-flex h-9 w-9 items-center justify-center rounded-full bg-black/65 text-white hover:bg-black disabled:opacity-30 cursor-pointer"
                >
                  <ChevronRight className="h-5 w-5" />
                </button>
              </>
            ) : null}
          </div>

          {slides.length > 1 ? (
            <div className="mt-3 flex flex-wrap items-center justify-center gap-1.5">
              {slides.map((s, idx) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => setSlideIdx(idx)}
                  aria-label={`Pilih slide ${idx + 1}`}
                  className={`h-2 rounded-full transition-all cursor-pointer ${
                    idx === safeIdx ? "w-5 bg-[#F6BA42]" : "w-2 bg-white/40 hover:bg-white/75"
                  }`}
                />
              ))}
            </div>
          ) : null}
        </div>

        {/* Right: Caption, Download, Save to Collection & Fresh Idea */}
        <div className="flex w-full flex-col justify-between overflow-y-auto p-5 lg:w-[400px] lg:shrink-0">
          <div className="space-y-4">
            <div className="flex items-start justify-between gap-2 border-b border-[#EAE6E0] pb-3">
              <div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="rounded-full bg-[#141414] px-2.5 py-0.5 text-[10.5px] font-bold text-white">
                    {post.accountLabel}
                  </span>
                  <span className="rounded bg-[#F7F5F2] px-2 py-0.5 font-mono text-[10px] font-semibold text-[#5C5752]">
                    {post.mediaType.toUpperCase()} · {post.aspectRatio}
                  </span>
                </div>
                <p className="mt-1.5 font-mono text-[11px] text-[#5C5752]">
                  {formatShortDateId(post.date)} · {formatIdNumber(post.likes)} suka · {formatIdNumber(post.comments)} komen
                </p>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Tutup pratinjau"
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[#5C5752] hover:bg-[#F7F5F2] cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div>
              <h3 className="text-sm font-bold leading-snug text-[#141414]">{post.title}</h3>
              <p className="mt-2 max-h-44 overflow-y-auto whitespace-pre-line text-xs leading-relaxed text-[#5C5752]">
                {post.caption || post.title}
              </p>
            </div>

            {/* Save to Collection Group */}
            <div className="rounded-2xl border border-[#EAE6E0] bg-[#FCFBF9] p-3.5 space-y-2.5">
              <p className="text-[11px] font-bold text-[#141414]">Simpan ke Kelompok Koleksi</p>
              <div className="flex flex-wrap gap-1.5">
                {collections.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => setSelectedColId(c.id)}
                    className={`rounded-full border px-2.5 py-1 text-[10.5px] font-semibold cursor-pointer ${
                      selectedColId === c.id
                        ? "border-[#141414] bg-[#141414] text-white"
                        : "border-[#EAE6E0] bg-white text-[#5C5752] hover:text-[#141414]"
                    }`}
                  >
                    {c.name} ({c.itemCount})
                  </button>
                ))}
              </div>
              <div className="flex gap-1.5">
                <input
                  value={newColName}
                  onChange={(e) => setNewColName(e.target.value)}
                  placeholder="Buat kelompok baru..."
                  className="min-w-0 flex-1 rounded-full border border-[#EAE6E0] bg-white px-3 py-1.5 text-[11px] text-[#141414] focus:border-[#BE2930] focus:outline-none"
                />
                <button
                  type="button"
                  disabled={creatingCol || newColName.trim().length < 2}
                  onClick={() => void handleCreateCol()}
                  className="inline-flex items-center gap-1 rounded-full border border-[#EAE6E0] bg-white px-3 py-1.5 text-[11px] font-semibold text-[#141414] hover:bg-[#F7F5F2] disabled:opacity-40 cursor-pointer"
                >
                  <FolderPlus className="h-3 w-3" />
                  <span>Buat</span>
                </button>
              </div>
              <button
                type="button"
                disabled={savingRef}
                onClick={() => void handleSave()}
                className="flex w-full items-center justify-center gap-1.5 rounded-full bg-[#BE2930] px-4 py-2 text-xs font-semibold text-white hover:bg-[#8E1E24] disabled:opacity-50 cursor-pointer"
              >
                {savingRef ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Bookmark className="h-3.5 w-3.5" />}
                <span>Simpan Referensi Ini</span>
              </button>
              {savedNotice ? (
                <p className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#1E4D2B]">
                  <Check className="h-3.5 w-3.5" />
                  <span>{savedNotice}</span>
                </p>
              ) : null}
            </div>
          </div>

          <div className="mt-4 space-y-2 border-t border-[#EAE6E0] pt-3.5">
            {downloadErr ? <p className="text-[11px] font-semibold text-[#8E1E24]">{downloadErr}</p> : null}
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={downloading}
                onClick={() => void handleDownload()}
                className="inline-flex items-center justify-center gap-1.5 rounded-full border border-[#EAE6E0] bg-white px-3 py-2 text-xs font-semibold text-[#141414] hover:bg-[#F7F5F2] disabled:opacity-50 cursor-pointer"
              >
                {downloading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Download className="h-3.5 w-3.5" />}
                <span className="truncate">{downloadLabel}</span>
              </button>
              {safePermalink ? (
                <a
                  href={safePermalink}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center justify-center gap-1.5 rounded-full border border-[#EAE6E0] bg-white px-3 py-2 text-xs font-semibold text-[#141414] hover:bg-[#F7F5F2]"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  <span>Buka di IG</span>
                </a>
              ) : null}
            </div>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => {
                  onGenerateFreshIdea(post);
                  onClose();
                }}
                className="inline-flex items-center justify-center gap-1.5 rounded-full border border-[#F6BA42] bg-[#FEF6E4] px-3 py-2 text-xs font-semibold text-[#141414] hover:bg-[#FDEBC2] cursor-pointer"
              >
                <Sparkles className="h-3.5 w-3.5 text-[#BE2930]" />
                <span>Fresh Idea</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  onSendToBrief(`Adaptasi ${post.mediaType === "reel" ? "Reels 9:16" : "Carousel 4:5"} untuk @surabaya terinspirasi ${post.accountLabel}: ${post.title}`);
                  onClose();
                }}
                className="inline-flex items-center justify-center gap-1.5 rounded-full bg-[#141414] px-3 py-2 text-xs font-semibold text-white hover:bg-[#333333] cursor-pointer"
              >
                <span>Ke Brief</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}
