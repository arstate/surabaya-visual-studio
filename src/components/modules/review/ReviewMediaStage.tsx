"use client";

import { useRef, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  Download,
  ExternalLink,
  Film,
  ImagePlus,
  Loader2,
  Lock,
  Trash2,
  Upload,
} from "lucide-react";
import { CustomDropdown } from "@/components/ui/CustomDropdown";
import { ProfileAvatar } from "@/components/ui/ProfileAvatar";
import { SlideCanvas } from "@/components/slides/SlideCanvas";
import { safeExternalUrl } from "@/lib/format";
import type {
  ReviewMediaAsset,
  ReviewProject,
  ReviewVersion,
  CarouselSlide,
} from "@/types/studio";

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 KB";
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function ReviewMediaStage({
  project,
  activeVersionObj,
  slides,
  activeSlide,
  safeSlideIdx,
  totalStageCount,
  hasRealMedia,
  videoAsset,
  activeMediaAsset,
  activeVideoSlide,
  activeImageAsset,
  slideCommentCounts,
  showSafeZone,
  uploadingMedia,
  isApproved,
  canEditCaption,
  igStageCaption,
  isLongCaption,
  captionDraft,
  editingCaption,
  savingCaption,
  designApp,
  designLink,
  designNotes,
  savingDesign,
  onToggleSafeZone,
  onSelectSlide,
  onPrevSlide,
  onNextSlide,
  onUploadMediaFiles,
  onDeleteMediaAsset,
  onCaptionDraftChange,
  onSetEditingCaption,
  onSaveCaption,
  onDesignAppChange,
  onDesignLinkChange,
  onDesignNotesChange,
  onSaveDesignSource,
}: {
  project: ReviewProject;
  activeVersionObj: ReviewVersion | undefined;
  slides: CarouselSlide[];
  activeSlide: CarouselSlide | undefined;
  safeSlideIdx: number;
  totalStageCount: number;
  hasRealMedia: boolean;
  videoAsset: ReviewMediaAsset | null;
  activeMediaAsset: ReviewMediaAsset | null;
  activeVideoSlide: ReviewMediaAsset | null;
  activeImageAsset: ReviewMediaAsset | null;
  slideCommentCounts: Record<number, number>;
  showSafeZone: boolean;
  uploadingMedia: boolean;
  isApproved: boolean;
  canEditCaption: boolean;
  igStageCaption: string;
  isLongCaption: boolean;
  captionDraft: string;
  editingCaption: boolean;
  savingCaption: boolean;
  designApp: string;
  designLink: string;
  designNotes: string;
  savingDesign: boolean;
  onToggleSafeZone: () => void;
  onSelectSlide: (idx: number) => void;
  onPrevSlide: () => void;
  onNextSlide: () => void;
  onUploadMediaFiles: (files: FileList | null, opts?: { replace?: boolean }) => Promise<void>;
  onDeleteMediaAsset: (asset: ReviewMediaAsset) => Promise<void>;
  onCaptionDraftChange: (val: string) => void;
  onSetEditingCaption: (open: boolean) => void;
  onSaveCaption: () => Promise<void>;
  onDesignAppChange: (val: string) => void;
  onDesignLinkChange: (val: string) => void;
  onDesignNotesChange: (val: string) => void;
  onSaveDesignSource: () => Promise<void>;
}) {
  const [confirmDeleteAssetId, setConfirmDeleteAssetId] = useState<string | null>(null);
  const [captionExpanded, setCaptionExpanded] = useState(false);
  const [dragOverMedia, setDragOverMedia] = useState(false);
  const touchStartXRef = useRef<number | null>(null);

  const headerPct = project.format === "9:16" ? 15.625 : 10;
  const bottomPct = project.format === "9:16" ? 27.08 : 10;

  return (
    <div className="min-w-0 space-y-4">
      <div className="card-warm overflow-hidden p-0">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#EAE6E0] px-4 py-3">
          <div className="flex min-w-0 items-center gap-2.5">
            <ProfileAvatar name={project.pic || "surabaya"} size="xs" />
            <div className="min-w-0">
              <p className="truncate text-xs font-bold text-[#141414]">
                surabaya
                <span className="ml-1.5 font-normal text-[#5C5752]">
                  ·{" "}
                  {videoAsset
                    ? "Reels"
                    : hasRealMedia && activeMediaAsset
                      ? activeMediaAsset.kind === "video"
                        ? "Motion"
                        : "Feed"
                      : "Draf"}
                </span>
              </p>
              <p className="truncate text-[10.5px] text-[#5C5752]">
                {videoAsset
                  ? videoAsset.filename
                  : hasRealMedia && activeMediaAsset
                    ? activeMediaAsset.filename
                    : `Slide ${String(safeSlideIdx + 1).padStart(2, "0")} dari ${String(slides.length).padStart(2, "0")}`}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {videoAsset ? (
              <span className="rounded-full bg-[#EEF9F4] border border-[#6DA06F]/40 px-2 py-0.5 font-mono text-[10px] font-semibold text-[#141414]">
                {videoAsset.previewSizeBytes
                  ? `Preview ${formatBytes(videoAsset.previewSizeBytes)} · HD ${formatBytes(videoAsset.sizeBytes)}`
                  : formatBytes(videoAsset.sizeBytes)}
              </span>
            ) : hasRealMedia && activeVideoSlide ? (
              <span className="rounded-full bg-[#EEF9F4] border border-[#6DA06F]/40 px-2 py-0.5 font-mono text-[10px] font-semibold text-[#141414]">
                {activeVideoSlide.previewSizeBytes
                  ? `Motion · ${formatBytes(activeVideoSlide.previewSizeBytes)} / HD ${formatBytes(activeVideoSlide.sizeBytes)}`
                  : `Motion · ${formatBytes(activeVideoSlide.sizeBytes)}`}
              </span>
            ) : hasRealMedia && activeImageAsset ? (
              <span className="rounded-full bg-[#EEF9F4] border border-[#6DA06F]/40 px-2 py-0.5 font-mono text-[10px] font-semibold text-[#141414]">
                {formatBytes(activeImageAsset.sizeBytes)}
              </span>
            ) : (
              <span className="rounded-full bg-[#FEF6E4] border border-[#F6BA42]/60 px-2 py-0.5 text-[10px] font-semibold text-[#8B420F]">
                Pratinjau Teks
              </span>
            )}
            <button
              type="button"
              onClick={onToggleSafeZone}
              className={`rounded-full border px-2.5 py-1 text-[10.5px] font-semibold cursor-pointer ${
                showSafeZone
                  ? "border-[#6DA06F] bg-[#ECF4EC] text-[#141414]"
                  : "border-[#EAE6E0] bg-white text-[#5C5752]"
              }`}
            >
              Safe-Zone {showSafeZone ? "Aktif" : "Mati"}
            </button>
          </div>
        </div>

        {videoAsset ? (
          <div className="bg-[#111111]">
            <div className="relative mx-auto w-full max-w-[420px] aspect-[9/16] bg-black">
              <video
                key={videoAsset.id}
                src={videoAsset.previewUrl || videoAsset.url}
                controls
                playsInline
                preload="metadata"
                className="h-full w-full object-contain bg-black"
              />
              {showSafeZone ? (
                <div className="pointer-events-none absolute inset-0 z-20">
                  <div
                    className="absolute inset-x-0 top-0 border-b border-dashed border-[#BE2930]/90 bg-[#BE2930]/15"
                    style={{ height: "15.625%" }}
                  >
                    <span className="absolute right-2 top-1.5 rounded bg-[#141414]/85 px-1.5 py-0.5 font-mono text-[8.5px] text-white">
                      Header Y:0–300
                    </span>
                  </div>
                  <div
                    className="absolute inset-x-2 border border-dashed border-[#6DA06F]"
                    style={{ top: "15.625%", bottom: "27.08%" }}
                  >
                    <span className="absolute right-1.5 top-1.5 rounded bg-[#6DA06F] px-1.5 py-0.5 font-mono text-[8px] font-semibold text-[#141414]">
                      Aman Y:300–1400
                    </span>
                  </div>
                  <div
                    className="absolute inset-x-0 bottom-0 border-t border-dashed border-[#BE2930]/90 bg-[#BE2930]/15"
                    style={{ height: "27.08%" }}
                  >
                    <span className="absolute right-2 top-1.5 rounded bg-[#141414]/85 px-1.5 py-0.5 font-mono text-[8.5px] text-white">
                      UI Reels Y:1400–1920
                    </span>
                  </div>
                </div>
              ) : null}
            </div>
          </div>
        ) : (
          <div
            className="relative w-full select-none bg-[#141414]"
            onTouchStart={(e) => {
              touchStartXRef.current = e.touches[0]?.clientX ?? null;
            }}
            onTouchEnd={(e) => {
              if (touchStartXRef.current === null || totalStageCount <= 1) return;
              const endX = e.changedTouches[0]?.clientX ?? touchStartXRef.current;
              const dx = endX - touchStartXRef.current;
              touchStartXRef.current = null;
              if (Math.abs(dx) < 42) return;
              if (dx < 0) {
                setConfirmDeleteAssetId(null);
                onNextSlide();
              } else {
                setConfirmDeleteAssetId(null);
                onPrevSlide();
              }
            }}
          >
            <div
              className={`relative mx-auto w-full overflow-hidden ${
                project.format === "9:16" ? "max-w-[420px] aspect-[9/16]" : "aspect-[4/5]"
              }`}
            >
              {activeMediaAsset ? (
                activeVideoSlide ? (
                  <video
                    key={activeVideoSlide.id}
                    src={activeVideoSlide.previewUrl || activeVideoSlide.url}
                    controls
                    autoPlay
                    loop
                    muted
                    playsInline
                    preload="metadata"
                    className="h-full w-full object-contain bg-black"
                  />
                ) : (
                  <img
                    src={activeMediaAsset.url}
                    alt={activeMediaAsset.filename}
                    draggable={false}
                    className="h-full w-full object-contain bg-[#141414]"
                  />
                )
              ) : activeSlide ? (
                <div className="flex h-full w-full items-center justify-center bg-[#F7F5F2] p-4">
                  <div className="w-full max-w-[380px]">
                    <SlideCanvas
                      slide={activeSlide}
                      format={project.format}
                      showSafeZone={showSafeZone}
                    />
                  </div>
                </div>
              ) : null}

              {totalStageCount > 1 ? (
                <span className="pointer-events-none absolute left-3 top-3 z-20 rounded-full bg-[#141414]/75 px-2.5 py-1 font-mono text-[11px] font-semibold text-white backdrop-blur-sm tabular-nums">
                  {safeSlideIdx + 1}/{totalStageCount}
                </span>
              ) : null}

              {activeMediaAsset ? (
                confirmDeleteAssetId === activeMediaAsset.id ? (
                  <div className="absolute right-3 top-3 z-30 flex items-center gap-1 rounded-full bg-[#141414]/90 p-1 text-white shadow">
                    <button
                      type="button"
                      disabled={uploadingMedia}
                      onClick={() => void onDeleteMediaAsset(activeMediaAsset).then(() => setConfirmDeleteAssetId(null))}
                      className="rounded-full bg-[#BE2930] px-2.5 py-1 text-[10px] font-semibold text-white hover:bg-[#8E1E24] cursor-pointer"
                    >
                      Hapus
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteAssetId(null)}
                      className="rounded-full bg-white/15 px-2.5 py-1 text-[10px] font-semibold text-white hover:bg-white/25 cursor-pointer"
                    >
                      Batal
                    </button>
                  </div>
                ) : (
                  <div className="absolute right-3 top-3 z-30 flex items-center gap-1.5">
                    <a
                      href={`${activeMediaAsset.url}?download=1&name=${encodeURIComponent(activeMediaAsset.filename)}`}
                      title="Unduh HD asli"
                      aria-label="Unduh slide HD asli"
                      className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-[#141414]/70 text-white backdrop-blur-sm transition-colors hover:bg-[#6DA06F]"
                    >
                      <Download className="h-3.5 w-3.5" />
                    </a>
                    <button
                      type="button"
                      disabled={uploadingMedia}
                      onClick={() => setConfirmDeleteAssetId(activeMediaAsset.id)}
                      aria-label="Hapus slide ini"
                      title="Hapus slide ini"
                      className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-[#141414]/70 text-white backdrop-blur-sm transition-colors hover:bg-[#BE2930] cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                )
              ) : null}

              {totalStageCount > 1 && safeSlideIdx > 0 ? (
                <button
                  type="button"
                  onClick={() => {
                    setConfirmDeleteAssetId(null);
                    onPrevSlide();
                  }}
                  aria-label="Slide sebelumnya"
                  className="absolute left-3 top-1/2 z-20 inline-flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full bg-white/90 text-[#141414] shadow-md transition hover:bg-white cursor-pointer"
                >
                  <ChevronLeft className="h-5 w-5" />
                </button>
              ) : null}
              {totalStageCount > 1 && safeSlideIdx < totalStageCount - 1 ? (
                <button
                  type="button"
                  onClick={() => {
                    setConfirmDeleteAssetId(null);
                    onNextSlide();
                  }}
                  aria-label="Slide berikutnya"
                  className="absolute right-3 top-1/2 z-20 inline-flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full bg-white/90 text-[#141414] shadow-md transition hover:bg-white cursor-pointer"
                >
                  <ChevronRight className="h-5 w-5" />
                </button>
              ) : null}

              {activeMediaAsset && showSafeZone ? (
                <div className="pointer-events-none absolute inset-0 z-20">
                  <div
                    className="absolute inset-x-0 top-0 border-b border-dashed border-[#BE2930]/90 bg-[#BE2930]/15"
                    style={{ height: `${headerPct}%` }}
                  >
                    <span className="absolute left-2 top-1 rounded bg-[#141414]/85 px-1.5 py-0.5 font-mono text-[8.5px] text-white">
                      {project.format === "9:16" ? "Header Y:0–300" : "Header Y:0–135"}
                    </span>
                  </div>
                  <div
                    className="absolute inset-x-2 border border-dashed border-[#6DA06F]"
                    style={{ top: `${headerPct}%`, bottom: `${bottomPct}%` }}
                  >
                    <span className="absolute right-1.5 top-1 rounded bg-[#6DA06F] px-1.5 py-0.5 font-mono text-[8px] font-semibold text-[#141414]">
                      {project.format === "9:16" ? "Aman Y:300–1400" : "Aman 1080×1080"}
                    </span>
                  </div>
                  <div
                    className="absolute inset-x-0 bottom-0 border-t border-dashed border-[#BE2930]/90 bg-[#BE2930]/15"
                    style={{ height: `${bottomPct}%` }}
                  >
                    <span className="absolute left-2 bottom-1 rounded bg-[#141414]/85 px-1.5 py-0.5 font-mono text-[8.5px] text-white">
                      {project.format === "9:16" ? "UI Y:1400–1920" : "Footer Y:1215–1350"}
                    </span>
                  </div>
                </div>
              ) : null}
            </div>
          </div>
        )}

        <div className="space-y-3 border-t border-[#EAE6E0] px-4 py-3.5">
          {!videoAsset && totalStageCount > 1 ? (
            <div className="flex items-center justify-center gap-1.5" role="tablist" aria-label="Pilih slide">
              {Array.from({ length: totalStageCount }).map((_, idx) => {
                const active = idx === safeSlideIdx;
                const openCount = hasRealMedia
                  ? slideCommentCounts[idx] ?? 0
                  : project.comments.filter((c) => c.slideNumber === idx + 1 && c.status === "terbuka").length;
                return (
                  <button
                    key={idx}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    aria-label={`Slide ${idx + 1}${openCount > 0 ? `, ${openCount} catatan terbuka` : ""}`}
                    onClick={() => {
                      setConfirmDeleteAssetId(null);
                      onSelectSlide(idx);
                    }}
                    className={`relative rounded-full transition-all cursor-pointer ${
                      active
                        ? "h-2 w-5 bg-[#BE2930]"
                        : openCount > 0
                          ? "h-2 w-2 bg-[#F6BA42] hover:bg-[#BE2930]"
                          : "h-1.5 w-1.5 bg-[#D4CFC7] hover:bg-[#8F8A82]"
                    }`}
                  />
                );
              })}
            </div>
          ) : null}

          {videoAsset ? (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <a
                  href={`${videoAsset.url}?download=1&name=${encodeURIComponent(videoAsset.filename)}`}
                  className="inline-flex items-center gap-1 rounded-full bg-[#141414] px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-[#333333]"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>Unduh HD ({formatBytes(videoAsset.sizeBytes)})</span>
                </a>
                <a
                  href={videoAsset.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 rounded-full border border-[#EAE6E0] bg-white px-3 py-1.5 text-[11px] font-semibold text-[#141414] hover:border-[#BE2930]"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  <span>Putar HD</span>
                </a>
              </div>
              {confirmDeleteAssetId === videoAsset.id ? (
                <span className="inline-flex items-center gap-1.5 text-[11px]">
                  <span className="font-semibold text-[#8E1E24]">Hapus video?</span>
                  <button
                    type="button"
                    disabled={uploadingMedia}
                    onClick={() => void onDeleteMediaAsset(videoAsset).then(() => setConfirmDeleteAssetId(null))}
                    className="rounded-full bg-[#BE2930] px-2.5 py-0.5 text-[10px] font-semibold text-white hover:bg-[#8E1E24] disabled:opacity-50 cursor-pointer"
                  >
                    Ya, Hapus
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteAssetId(null)}
                    className="rounded-full border border-[#EAE6E0] bg-white px-2.5 py-0.5 text-[10px] font-semibold text-[#141414] hover:bg-[#F7F5F2] cursor-pointer"
                  >
                    Batal
                  </button>
                </span>
              ) : (
                <button
                  type="button"
                  disabled={uploadingMedia}
                  onClick={() => setConfirmDeleteAssetId(videoAsset.id)}
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#8E1E24] hover:underline disabled:opacity-50 cursor-pointer"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>Hapus Video</span>
                </button>
              )}
            </div>
          ) : activeVideoSlide ? (
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#5C5752]">
              <span>Slide {safeSlideIdx + 1} berupa motion video MP4</span>
              <a
                href={`${activeVideoSlide.url}?download=1&name=${encodeURIComponent(activeVideoSlide.filename)}`}
                className="inline-flex items-center gap-1 font-semibold text-[#141414] hover:text-[#BE2930]"
              >
                <Download className="h-3.5 w-3.5" />
                <span>Unduh Motion HD ({formatBytes(activeVideoSlide.sizeBytes)})</span>
              </a>
            </div>
          ) : null}

          <div className="pt-0.5">
            <div className="mb-1.5 flex items-center justify-between gap-2">
              <span className="text-[11px] font-bold text-[#141414]">Caption</span>
              {canEditCaption && !editingCaption ? (
                <button
                  type="button"
                  onClick={() => {
                    onCaptionDraftChange(project.caption || "");
                    onSetEditingCaption(true);
                  }}
                  className="rounded-full border border-[#EAE6E0] bg-white px-2.5 py-0.5 text-[10.5px] font-semibold text-[#141414] hover:bg-[#F7F5F2] cursor-pointer"
                >
                  Edit
                </button>
              ) : !canEditCaption ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-[#F7F5F2] px-2 py-0.5 text-[10px] font-medium text-[#5C5752]">
                  <Lock className="h-2.5 w-2.5" />
                  <span>
                    {isApproved ? "Terkunci (ACC)" : `Milik ${project.pic || "PIC lain"}`}
                  </span>
                </span>
              ) : null}
            </div>
            {editingCaption ? (
              <div className="space-y-2">
                <textarea
                  rows={6}
                  maxLength={2200}
                  value={captionDraft}
                  onChange={(e) => onCaptionDraftChange(e.target.value)}
                  placeholder="Tulis caption pendamping unggahan..."
                  className="w-full rounded-xl border border-[#EAE6E0] bg-[#F7F5F2] p-3 text-xs leading-relaxed text-[#141414] focus:border-[#BE2930] focus:bg-white focus:outline-none"
                />
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-[10px] text-[#5C5752]">
                    {captionDraft.length}/2200 karakter
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={savingCaption}
                      onClick={() => {
                        onCaptionDraftChange(project.caption || "");
                        onSetEditingCaption(false);
                      }}
                      className="rounded-full border border-[#EAE6E0] bg-white px-3 py-1 text-[11px] font-semibold text-[#5C5752] hover:bg-[#F7F5F2] disabled:opacity-50 cursor-pointer"
                    >
                      Batal
                    </button>
                    <button
                      type="button"
                      disabled={savingCaption}
                      onClick={() => void onSaveCaption()}
                      className="inline-flex items-center gap-1.5 rounded-full bg-[#BE2930] px-3.5 py-1 text-[11px] font-bold text-white hover:bg-[#8E1E24] disabled:opacity-50 cursor-pointer"
                    >
                      {savingCaption ? <Loader2 className="h-3 w-3 animate-spin" /> : null}
                      <span>{savingCaption ? "Menyimpan..." : "Simpan"}</span>
                    </button>
                  </div>
                </div>
              </div>
            ) : (
              <div className="text-xs leading-relaxed text-[#141414]">
                <p
                  className={`whitespace-pre-line ${
                    !captionExpanded && isLongCaption ? "line-clamp-3" : ""
                  }`}
                >
                  <span className="mr-1.5 font-bold">surabaya</span>
                  {igStageCaption || "Belum ada caption pendamping."}
                </p>
                {isLongCaption ? (
                  <button
                    type="button"
                    onClick={() => setCaptionExpanded((v) => !v)}
                    className="mt-1 text-[11px] font-semibold text-[#5C5752] hover:text-[#141414] cursor-pointer"
                  >
                    {captionExpanded ? "ringkas" : "selengkapnya"}
                  </button>
                ) : null}
              </div>
            )}
          </div>

          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragOverMedia(true);
            }}
            onDragLeave={() => setDragOverMedia(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragOverMedia(false);
              void onUploadMediaFiles(e.dataTransfer.files);
            }}
            className={`rounded-xl border border-dashed p-3 transition-colors ${
              dragOverMedia
                ? "border-[#BE2930] bg-[#FCECEC]/60"
                : "border-[#EAE6E0] bg-[#FCFBF9]"
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2.5">
              <div className="min-w-0">
                <p className="flex items-center gap-1.5 text-[11px] font-bold text-[#141414]">
                  <Upload className="h-3.5 w-3.5 text-[#BE2930]" />
                  <span>Unggah Media (v{activeVersionObj?.version})</span>
                </p>
                <p className="mt-0.5 text-[10.5px] text-[#5C5752]">
                  Gambar PNG/JPG/WebP (maks 20 MB) atau video MP4/WebM/MOV (maks 250 MB, preview otomatis ringan).
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-full bg-[#141414] px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-[#333333]">
                  {uploadingMedia ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <ImagePlus className="h-3.5 w-3.5" />
                  )}
                  <span>{hasRealMedia && !videoAsset ? "Tambah Slide" : "Pilih Gambar"}</span>
                  <input
                    type="file"
                    multiple
                    accept="image/png,image/jpeg,image/webp"
                    disabled={uploadingMedia}
                    className="sr-only"
                    onChange={(e) => {
                      void onUploadMediaFiles(e.target.files);
                      e.target.value = "";
                    }}
                  />
                </label>
                <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-full bg-[#BE2930] px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-[#8E1E24]">
                  {uploadingMedia ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Film className="h-3.5 w-3.5" />
                  )}
                  <span>{videoAsset ? "Ganti Video" : "Tambah Video"}</span>
                  <input
                    type="file"
                    accept="video/mp4,video/webm,video/quicktime"
                    disabled={uploadingMedia}
                    className="sr-only"
                    onChange={(e) => {
                      void onUploadMediaFiles(e.target.files, videoAsset ? { replace: true } : undefined);
                      e.target.value = "";
                    }}
                  />
                </label>
              </div>
            </div>
          </div>
        </div>
      </div>

      <div className="card-warm p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#EAE6E0] pb-3">
          <div>
            <h2 className="text-sm font-bold text-[#141414]">Lampiran Desain &amp; Sumber File</h2>
            <p className="mt-0.5 text-[11px] text-[#5C5752]">
              Simpan tautan file kerja (Figma, Canva, Drive) dan catatan teknis produksi.
            </p>
          </div>
          {safeExternalUrl(project.designLink) ? (
            <a
              href={safeExternalUrl(project.designLink) ?? "#"}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 rounded-full border border-[#BE2930]/35 bg-[#FCECEC] px-3 py-1 text-[11px] font-semibold text-[#8E1E24] hover:bg-[#BE2930] hover:text-white"
            >
              <span>Buka {project.designApp || "File"}</span>
              <ExternalLink className="h-3 w-3" />
            </a>
          ) : null}
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-[200px_minmax(0,1fr)]">
          <CustomDropdown
            label="Aplikasi Desain"
            value={designApp}
            onChange={onDesignAppChange}
            options={[
              { value: "Figma", label: "Figma" },
              { value: "Canva", label: "Canva" },
              { value: "Adobe Photoshop", label: "Adobe Photoshop" },
              { value: "Adobe Illustrator", label: "Adobe Illustrator" },
              { value: "CapCut / Premiere", label: "CapCut / Premiere" },
              { value: "Lainnya", label: "Lainnya" },
            ]}
          />
          <label className="block">
            <span className="mb-1.5 block text-[11px] font-semibold text-[#5C5752]">
              Tautan File Kerja (Opsional)
            </span>
            <input
              type="url"
              value={designLink}
              onChange={(e) => onDesignLinkChange(e.target.value)}
              placeholder="Tempel tautan Figma, Canva, atau Drive..."
              className="h-[42px] w-full rounded-xl border border-[#EAE6E0] bg-white px-3.5 text-xs text-[#141414] placeholder:text-[#A8A39B] focus:border-[#BE2930] focus:outline-none"
            />
          </label>
        </div>

        <label className="block">
          <span className="mb-1.5 block text-[11px] font-semibold text-[#5C5752]">
            Catatan File Desain
          </span>
          <textarea
            rows={2}
            value={designNotes}
            onChange={(e) => onDesignNotesChange(e.target.value)}
            placeholder="Mis. Frame 01–05, font Helvetica / Georgia, foto mentah dari liputan..."
            className="w-full resize-none rounded-xl border border-[#EAE6E0] bg-white px-3.5 py-2.5 text-xs leading-relaxed text-[#141414] placeholder:text-[#A8A39B] focus:border-[#BE2930] focus:outline-none"
          />
        </label>

        <div className="flex flex-wrap items-center justify-end gap-2 pt-0.5">
          <button
            type="button"
            disabled={savingDesign}
            onClick={() => void onSaveDesignSource()}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-full bg-[#141414] px-4 py-2 text-xs font-semibold text-white hover:bg-[#333333] disabled:opacity-60"
          >
            <span>{savingDesign ? "Menyimpan..." : "Simpan Tautan Desain"}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
