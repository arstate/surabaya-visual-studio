"use client";

import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import {
  Check,
  ChevronLeft,
  ChevronRight,
  ClipboardPaste,
  Copy,
  Download,
  ExternalLink,
  FileText,
  ImagePlus,
  Link2,
  Loader2,
  Maximize2,
  Palette,
  Plus,
  Sparkles,
  StickyNote,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { ColorPickerPopover } from "@/components/ui/ColorPickerPopover";
import { CopyButton } from "@/components/ui/CopyButton";
import { ProfileAvatar } from "@/components/ui/ProfileAvatar";
import { ConfirmDeleteModal } from "@/components/ui/ConfirmDeleteModal";
import { safeExternalUrl } from "@/lib/format";
import { PdfFrameViewer } from "./PdfFrameViewer";
import { isPdfItemUrl } from "./board-utils";
import type { MoodboardItem } from "@/types/studio";

type MoodboardFilter = "all" | "image" | "palette" | "note" | "link" | "pdf";

function safeMoodboardUrl(raw?: string): string | null {
  if (!raw) return null;
  if (/^\/api\/media\/[a-z0-9][a-z0-9_-]{0,119}\/[a-z0-9_-]+\.(png|jpg|jpeg|webp|gif|pdf)$/i.test(raw)) {
    return raw;
  }
  return safeExternalUrl(raw) ? raw : null;
}

function parseSourceFromNote(note?: string): { sourceUrl: string | null; sourceHost: string | null; restNote: string } {
  if (!note) return { sourceUrl: null, sourceHost: null, restNote: "" };
  const lines = note.split("\n");
  let sourceUrl: string | null = null;
  const kept: string[] = [];
  for (const line of lines) {
    const trimmed = line.trim();
    const m = trimmed.match(/^sumber:\s*(https?:\/\/\S+)/i);
    if (m && !sourceUrl && safeExternalUrl(m[1])) {
      sourceUrl = m[1];
      continue;
    }
    if (trimmed) kept.push(line);
  }
  let sourceHost: string | null = null;
  if (sourceUrl) {
    try {
      sourceHost = new URL(sourceUrl).hostname.replace(/^www\./i, "");
    } catch {
      sourceHost = "Sumber";
    }
  }
  return { sourceUrl, sourceHost, restNote: kept.join("\n").trim() };
}

function hexLuminance(hex: string): number {
  const clean = hex.replace("#", "");
  if (clean.length !== 6) return 0;
  const r = parseInt(clean.slice(0, 2), 16) / 255;
  const g = parseInt(clean.slice(2, 4), 16) / 255;
  const b = parseInt(clean.slice(4, 6), 16) / 255;
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function splitImageSlotTitle(rawTitle: string): { badge: string | null; label: string } {
  const parts = rawTitle.split(/\s+—\s+/);
  if (parts.length >= 2 && /^\d{1,2}\s*[·.-]/.test(parts[0])) {
    return { badge: parts[0].trim(), label: parts.slice(1).join(" — ").trim() };
  }
  return { badge: null, label: rawTitle };
}

function PaletteChip({
  item,
  busy,
  canDelete,
  onDelete,
}: {
  item: MoodboardItem;
  busy: boolean;
  canDelete: boolean;
  onDelete: () => void;
}) {
  const [copied, setCopied] = useState(false);
  const hex = (item.hex || "#141414").toUpperCase();
  const isLight = hexLuminance(hex) > 0.76;

  const copyHex = async () => {
    try {
      await navigator.clipboard.writeText(hex);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1400);
    } catch {
      // ignore clipboard denial
    }
  };

  return (
    <div className="group relative flex flex-col overflow-hidden rounded-2xl border border-[#EAE6E0] bg-white transition-colors hover:border-[#C9C2B8]">
      <button
        type="button"
        onClick={() => void copyHex()}
        title={`Salin kode warna ${hex}`}
        className="relative flex h-16 w-full cursor-pointer items-end justify-between border-b border-[#141414]/12 px-2.5 pb-2 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#BE2930]"
        style={{ backgroundColor: hex }}
      >
        <span
          className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-mono text-[10px] font-bold ${
            isLight
              ? "border border-[#141414]/15 bg-white/90 text-[#141414]"
              : "bg-[#141414]/75 text-white"
          }`}
        >
          {copied ? <Check className="h-2.5 w-2.5" /> : <Copy className="h-2.5 w-2.5 opacity-80" />}
          <span>{copied ? "Disalin" : hex}</span>
        </span>
      </button>
      <div className="flex min-w-0 flex-1 flex-col justify-between px-2.5 py-2">
        <div className="min-w-0">
          <div className="flex items-start justify-between gap-1.5">
            <h4 className="truncate text-[11px] font-bold text-[#141414]" title={item.title}>
              {item.title}
            </h4>
            {canDelete ? (
              <button
                type="button"
                disabled={busy}
                onClick={onDelete}
                aria-label={`Hapus warna ${item.title}`}
                className="shrink-0 rounded-md p-0.5 text-[#8A837A] transition-colors hover:bg-[#FCECEC] hover:text-[#8E1E24] disabled:opacity-40 cursor-pointer"
              >
                <Trash2 className="h-3 w-3" />
              </button>
            ) : null}
          </div>
          {item.note ? (
            <p className="mt-0.5 line-clamp-2 text-[10px] leading-snug text-[#5C5752]" title={item.note}>
              {item.note}
            </p>
          ) : null}
        </div>
      </div>
    </div>
  );
}

export function MoodboardSection({
  moodboard,
  waSummary,
  busy,
  generatingPdf = false,
  downloadingPdf = false,
  isLocked,
  canManage,
  onUploadFile,
  onAddItem,
  onCurateMoodboard,
  onDownloadMoodboardPdf,
  onDeleteItem,
  onPaste,
  onError,
}: {
  moodboard: MoodboardItem[];
  waSummary: string;
  busy: boolean;
  generatingPdf?: boolean;
  downloadingPdf?: boolean;
  isLocked: boolean;
  canManage: (createdById?: string) => boolean;
  onUploadFile: (file: File, opts?: { title?: string; note?: string }) => Promise<void>;
  onAddItem: (payload: {
    kind: MoodboardItem["kind"];
    title: string;
    url?: string;
    hex?: string;
    note?: string;
  }) => Promise<boolean>;
  onCurateMoodboard?: (prompt?: string, targetCount?: number, replaceExisting?: boolean) => Promise<boolean>;
  onDownloadMoodboardPdf?: () => Promise<void>;
  onDeleteItem: (itemId: string) => Promise<void>;
  onPaste: (e: React.ClipboardEvent) => void;
  onError: (msg: string) => void;
}) {
  const [mounted, setMounted] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [composerOpen, setComposerOpen] = useState(() => moodboard.length === 0);
  const [aiModalOpen, setAiModalOpen] = useState(false);
  const [aiPrompt, setAiPrompt] = useState("");
  const [aiTargetCount, setAiTargetCount] = useState("");
  const [aiReplaceExisting, setAiReplaceExisting] = useState(false);
  const [filter, setFilter] = useState<MoodboardFilter>("all");
  const [lightboxIdx, setLightboxIdx] = useState<number | null>(null);

  const [mbKind, setMbKind] = useState<MoodboardItem["kind"]>("image");
  const [mbTitle, setMbTitle] = useState("");
  const [mbUrl, setMbUrl] = useState("");
  const [mbHex, setMbHex] = useState("#BE2930");
  const [mbNote, setMbNote] = useState("");

  useEffect(() => {
    setMounted(true);
  }, []);

  const grouped = useMemo(() => {
    const palettes: MoodboardItem[] = [];
    const images: Array<{ item: MoodboardItem; url: string }> = [];
    const notesAndLinks: Array<{ item: MoodboardItem; url: string | null }> = [];
    const pdfs: Array<{ item: MoodboardItem; url: string }> = [];

    for (const item of moodboard) {
      const url = safeMoodboardUrl(item.url);
      if ((item.kind === "pdf" || isPdfItemUrl(url)) && url) {
        pdfs.push({ item, url });
      } else if (item.kind === "image" && url) {
        images.push({ item, url });
      } else if (item.kind === "palette" && item.hex) {
        palettes.push(item);
      } else {
        notesAndLinks.push({ item, url });
      }
    }
    return { palettes, images, notesAndLinks, pdfs };
  }, [moodboard]);

  const activeLightbox =
    lightboxIdx !== null && grouped.images[lightboxIdx] ? grouped.images[lightboxIdx] : null;

  useEffect(() => {
    setConfirmDeleteId(null);
    setLightboxIdx(null);
  }, [moodboard]);

  useEffect(() => {
    if (lightboxIdx !== null && !grouped.images[lightboxIdx]) {
      setLightboxIdx(null);
    }
  }, [grouped.images, lightboxIdx]);

  useEffect(() => {
    if (!aiModalOpen && lightboxIdx === null) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (lightboxIdx !== null) setLightboxIdx(null);
        else if (aiModalOpen && !generatingPdf) setAiModalOpen(false);
      } else if (lightboxIdx !== null && grouped.images.length > 1) {
        if (e.key === "ArrowRight") {
          setLightboxIdx((cur) => (cur === null ? null : (cur + 1) % grouped.images.length));
        } else if (e.key === "ArrowLeft") {
          setLightboxIdx((cur) =>
            cur === null ? null : (cur - 1 + grouped.images.length) % grouped.images.length,
          );
        }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKey);
    };
  }, [aiModalOpen, generatingPdf, lightboxIdx, grouped.images.length]);

  const noteCount = grouped.notesAndLinks.filter((x) => x.item.kind !== "link").length;
  const linkCount = grouped.notesAndLinks.filter((x) => x.item.kind === "link").length;

  const filterTabs: Array<{ id: MoodboardFilter; label: string; count: number }> = [
    { id: "all", label: "Semua", count: moodboard.length },
    ...(grouped.images.length > 0 ? [{ id: "image" as const, label: "Foto", count: grouped.images.length }] : []),
    ...(grouped.palettes.length > 0 ? [{ id: "palette" as const, label: "Palet", count: grouped.palettes.length }] : []),
    ...(noteCount > 0 ? [{ id: "note" as const, label: "Catatan", count: noteCount }] : []),
    ...(linkCount > 0 ? [{ id: "link" as const, label: "Tautan", count: linkCount }] : []),
    ...(grouped.pdfs.length > 0 ? [{ id: "pdf" as const, label: "PDF", count: grouped.pdfs.length }] : []),
  ];

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const title = mbTitle.trim();
    if (!title) {
      onError("Judul item wajib diisi.");
      return;
    }
    const ok = await onAddItem({
      kind: mbKind,
      title,
      url: mbKind === "image" || mbKind === "link" || mbKind === "pdf" ? mbUrl.trim() : undefined,
      hex: mbKind === "palette" ? mbHex.trim() : undefined,
      note: mbNote.trim() || undefined,
    });
    if (ok) {
      setMbTitle("");
      setMbUrl("");
      setMbNote("");
      setComposerOpen(false);
    }
  };

  const showPalettes = (filter === "all" || filter === "palette") && grouped.palettes.length > 0;
  const showImages = (filter === "all" || filter === "image") && grouped.images.length > 0;
  const filteredNotesLinks = grouped.notesAndLinks.filter((x) => {
    if (filter === "all") return true;
    if (filter === "link") return x.item.kind === "link";
    if (filter === "note") return x.item.kind !== "link";
    return false;
  });
  const showNotesLinks = filteredNotesLinks.length > 0;
  const showPdfs = (filter === "all" || filter === "pdf") && grouped.pdfs.length > 0;

  const activeLbMeta = activeLightbox ? parseSourceFromNote(activeLightbox.item.note) : null;

  return (
    <div className="mt-4 space-y-5" onPaste={onPaste}>
      {/* Compact toolbar */}
      <div className="card-warm p-3.5 sm:p-4">
        <div className="flex flex-col gap-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-sm font-bold text-[#141414]">
                Moodboard Proyek
              </h2>
              <span className="rounded-full bg-[#F7F5F2] px-2 py-0.5 font-mono text-[10px] font-semibold text-[#5C5752]">
                {moodboard.length} item
              </span>
              {grouped.images.length > 0 ? (
                <span className="text-[11px] text-[#5C5752]">
                  {grouped.images.length} foto · {grouped.palettes.length} warna
                  {grouped.notesAndLinks.length > 0 ? ` · ${grouped.notesAndLinks.length} catatan` : ""}
                </span>
              ) : null}
            </div>
            <p className="mt-0.5 hidden text-[11px] text-[#6B655E] sm:block">
              Tekan <kbd className="rounded border border-[#EAE6E0] bg-[#F7F5F2] px-1.5 py-0.5 font-mono text-[10px]">Ctrl+V</kbd> untuk tempel gambar langsung ke papan.
            </p>
          </div>

          <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-center">
            {!isLocked ? (
              <>
                {onCurateMoodboard ? (
                  <button
                    type="button"
                    disabled={busy || generatingPdf}
                    onClick={() => {
                      setAiReplaceExisting(false);
                      setAiModalOpen(true);
                    }}
                    className="inline-flex h-8 items-center justify-center gap-1.5 whitespace-nowrap rounded-full bg-[#141414] px-3.5 text-[11px] font-semibold text-white transition-colors hover:bg-[#333333] disabled:opacity-50 cursor-pointer"
                  >
                    {generatingPdf ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin text-[#F6BA42]" />
                    ) : (
                      <Sparkles className="h-3.5 w-3.5 text-[#F6BA42]" />
                    )}
                    <span>{generatingPdf ? "Mengkurasi..." : "Kurasi AI"}</span>
                  </button>
                ) : null}
                <button
                  type="button"
                  onClick={() => setComposerOpen((v) => !v)}
                  className={`inline-flex h-8 items-center justify-center gap-1.5 whitespace-nowrap rounded-full px-3.5 text-[11px] font-semibold transition-colors cursor-pointer ${
                    composerOpen
                      ? "border border-[#EAE6E0] bg-[#F7F5F2] text-[#141414]"
                      : "bg-[#BE2930] text-white hover:bg-[#8E1E24]"
                  }`}
                >
                  <Plus className={`h-3.5 w-3.5 transition-transform ${composerOpen ? "rotate-45" : ""}`} />
                  <span>{composerOpen ? "Tutup Form" : "Tambah Item"}</span>
                </button>
                {onDownloadMoodboardPdf ? (
                  <button
                    type="button"
                    disabled={busy || downloadingPdf || moodboard.length === 0}
                    onClick={() => void onDownloadMoodboardPdf()}
                    className="inline-flex h-8 items-center justify-center gap-1.5 whitespace-nowrap rounded-full border border-[#EAE6E0] bg-white px-3 text-[11px] font-semibold text-[#141414] hover:border-[#BE2930] hover:text-[#BE2930] disabled:opacity-50 cursor-pointer"
                  >
                    {downloadingPdf ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Download className="h-3.5 w-3.5" />
                    )}
                    <span>{downloadingPdf ? "Membuat..." : "Export PDF"}</span>
                  </button>
                ) : null}
                <label
                  className={`inline-flex h-8 items-center justify-center gap-1.5 whitespace-nowrap rounded-full border border-[#EAE6E0] bg-white px-3 text-[11px] font-semibold text-[#141414] ${
                    busy
                      ? "cursor-not-allowed opacity-50"
                      : "cursor-pointer hover:border-[#BE2930] hover:text-[#BE2930]"
                  }`}
                >
                  {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <FileText className="h-3.5 w-3.5" />}
                  <span>Unggah PDF</span>
                  <input
                    type="file"
                    aria-label="Unggah dokumen PDF moodboard"
                    accept="application/pdf,.pdf"
                    disabled={busy}
                    className="sr-only"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) {
                        void onUploadFile(
                          f,
                          composerOpen
                            ? { title: mbTitle.trim() || undefined, note: mbNote.trim() || undefined }
                            : undefined,
                        );
                      }
                      e.target.value = "";
                    }}
                  />
                </label>
              </>
            ) : null}
            <div className="col-span-2 sm:col-span-1">
              <CopyButton text={waSummary} label="Salin WA" variant="dark" />
            </div>
          </div>
        </div>

        {/* Filter pills */}
        {moodboard.length > 0 && filterTabs.length > 2 ? (
          <div className="scrollbar-none mt-3 flex flex-nowrap items-center gap-1.5 overflow-x-auto border-t border-[#EAE6E0] pt-3">
            {filterTabs.map((t) => {
              const active = filter === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setFilter(t.id)}
                  className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1 text-[11px] font-semibold transition-colors cursor-pointer ${
                    active
                      ? "bg-[#141414] text-white"
                      : "border border-[#EAE6E0] bg-[#F7F5F2] text-[#5C5752] hover:text-[#141414]"
                  }`}
                >
                  <span>{t.label}</span>
                  <span
                    className={`rounded-full px-1.5 py-0 font-mono text-[10px] ${
                      active ? "bg-white/20 text-white" : "bg-white text-[#5C5752]"
                    }`}
                  >
                    {t.count}
                  </span>
                </button>
              );
            })}
          </div>
        ) : null}

        {!isLocked && composerOpen ? (
          <div className="mt-3.5 space-y-3 border-t border-[#EAE6E0] pt-3.5">
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setDragOver(true);
              }}
              onDragLeave={() => setDragOver(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragOver(false);
                const f = Array.from(e.dataTransfer.files).find(
                  (x) =>
                    x.type.startsWith("image/") ||
                    x.type === "application/pdf" ||
                    /\.pdf$/i.test(x.name),
                );
                if (f) void onUploadFile(f, { title: mbTitle.trim() || undefined, note: mbNote.trim() || undefined });
              }}
              className={`flex flex-wrap items-center justify-between gap-3 rounded-xl border border-dashed px-3.5 py-2.5 transition-colors ${
                dragOver
                  ? "border-[#BE2930] bg-[#FCECEC]/70"
                  : "border-[#C9C2B8] bg-[#F7F5F2]"
              }`}
            >
              <div className="flex min-w-0 items-center gap-2.5">
                <ClipboardPaste className="h-4 w-4 shrink-0 text-[#BE2930]" />
                <p className="text-[11px] text-[#5C5752]">
                  Tarik file ke sini atau tempel gambar (PNG/JPG/WebP maks 10 MB · PDF maks 25 MB).
                </p>
              </div>
              <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-full bg-[#141414] px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-[#333333]">
                {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Upload className="h-3.5 w-3.5" />}
                <span>Pilih Gambar</span>
                <input
                  type="file"
                  aria-label="Pilih file gambar moodboard"
                  accept="image/png,image/jpeg,image/webp,image/gif"
                  disabled={busy}
                  className="sr-only"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) void onUploadFile(f, { title: mbTitle.trim() || undefined, note: mbNote.trim() || undefined });
                    e.target.value = "";
                  }}
                />
              </label>
            </div>

            <form onSubmit={handleSubmit} className="space-y-3 rounded-2xl border border-[#EAE6E0] bg-white p-4">
              <div className="flex flex-wrap gap-1.5">
                {(
                  [
                    { id: "image", label: "URL Gambar", icon: ImagePlus },
                    { id: "link", label: "Tautan", icon: Link2 },
                    { id: "pdf", label: "URL PDF", icon: FileText },
                    { id: "palette", label: "Palet Hex", icon: Palette },
                    { id: "note", label: "Catatan", icon: StickyNote },
                  ] as const
                ).map((opt) => {
                  const Icon = opt.icon;
                  const active = mbKind === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setMbKind(opt.id)}
                      className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-[11px] font-semibold cursor-pointer ${
                        active
                          ? "border-[#141414] bg-[#141414] text-white"
                          : "border-[#EAE6E0] bg-[#F7F5F2] text-[#5C5752] hover:text-[#141414]"
                      }`}
                    >
                      <Icon className="h-3.5 w-3.5" />
                      <span>{opt.label}</span>
                    </button>
                  );
                })}
              </div>

              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                <label className="block">
                  <span className="sr-only">Judul referensi</span>
                  <input
                    required
                    aria-label="Judul referensi"
                    value={mbTitle}
                    onChange={(e) => setMbTitle(e.target.value)}
                    placeholder="Judul referensi (mis. Komposisi Grid / Warna Hangat)..."
                    className="w-full rounded-xl border border-[#EAE6E0] bg-[#F7F5F2] px-3 py-2 text-xs text-[#141414] focus:border-[#BE2930] focus:bg-white focus:outline-none"
                  />
                </label>
                {mbKind === "image" || mbKind === "link" || mbKind === "pdf" ? (
                  <label className="block">
                    <span className="sr-only">URL referensi</span>
                    <input
                      required
                      type="url"
                      aria-label="URL referensi"
                      value={mbUrl}
                      onChange={(e) => setMbUrl(e.target.value)}
                      placeholder={
                        mbKind === "image"
                          ? "https://.../gambar.jpg"
                          : mbKind === "pdf"
                            ? "https://.../moodboard.pdf"
                            : "https://figma.com/..."
                      }
                      className="w-full rounded-xl border border-[#EAE6E0] bg-[#F7F5F2] px-3 py-2 text-xs text-[#141414] focus:border-[#BE2930] focus:bg-white focus:outline-none"
                    />
                  </label>
                ) : mbKind === "palette" ? (
                  <ColorPickerPopover
                    value={mbHex}
                    onChange={(nextHex) => setMbHex(nextHex)}
                    onPickName={(pickedName) => {
                      if (!mbTitle.trim()) setMbTitle(pickedName);
                    }}
                    recentColors={grouped.palettes.map((m) => m.hex as string)}
                    disabled={busy}
                  />
                ) : (
                  <label className="block">
                    <span className="sr-only">Catatan arahan visual</span>
                    <input
                      aria-label="Catatan arahan visual"
                      value={mbNote}
                      onChange={(e) => setMbNote(e.target.value)}
                      placeholder="Catatan arahan visual..."
                      className="w-full rounded-xl border border-[#EAE6E0] bg-[#F7F5F2] px-3 py-2 text-xs text-[#141414] focus:border-[#BE2930] focus:bg-white focus:outline-none"
                    />
                  </label>
                )}
              </div>

              {mbKind !== "note" ? (
                <label className="block">
                  <span className="sr-only">Catatan singkat opsional</span>
                  <input
                    aria-label="Catatan singkat opsional"
                    value={mbNote}
                    onChange={(e) => setMbNote(e.target.value)}
                    placeholder="Catatan singkat (opsional)..."
                    className="w-full rounded-xl border border-[#EAE6E0] bg-[#F7F5F2] px-3 py-2 text-xs text-[#141414] focus:border-[#BE2930] focus:bg-white focus:outline-none"
                  />
                </label>
              ) : null}

              <div className="flex items-center justify-end gap-2">
                <button
                  type="submit"
                  disabled={busy}
                  className="inline-flex items-center gap-1.5 rounded-full bg-[#BE2930] px-4 py-2 text-xs font-semibold text-white hover:bg-[#8E1E24] disabled:opacity-50 cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>Simpan ke Moodboard</span>
                </button>
              </div>
            </form>
          </div>
        ) : null}
      </div>

      {moodboard.length === 0 ? (
        <div className="card-warm p-10 text-center text-xs text-[#5C5752]">
          Belum ada referensi moodboard. Tekan <strong>Ctrl+V</strong> setelah menyalin gambar dari internet, klik <strong>Kurasi AI</strong>, atau tambahkan palet/tautan di atas.
        </div>
      ) : (
        <div className="space-y-6">
          {/* 1. Compact Color Palette Strip */}
          {showPalettes ? (
            <section aria-labelledby="mb-sec-palette" className="space-y-2.5">
              <div className="flex items-center justify-between gap-2 px-0.5">
                <h3 id="mb-sec-palette" className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#5C5752]">
                  <Palette className="h-3.5 w-3.5 text-[#BE2930]" />
                  <span>Palet Warna</span>
                  <span className="font-mono text-[10px] font-semibold text-[#8A837A]">({grouped.palettes.length})</span>
                </h3>
                <span className="text-[10px] text-[#8A837A]">Klik swatch untuk salin HEX</span>
              </div>
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5">
                {grouped.palettes.map((item) => (
                  <PaletteChip
                    key={item.id}
                    item={item}
                    busy={busy}
                    canDelete={canManage(item.createdById)}
                    onDelete={() => setConfirmDeleteId(item.id)}
                  />
                ))}
              </div>
            </section>
          ) : null}

          {/* 2. Masonry Photo Reference Gallery */}
          {showImages ? (
            <section aria-labelledby="mb-sec-images" className="space-y-2.5">
              <div className="flex items-center justify-between gap-2 px-0.5">
                <h3 id="mb-sec-images" className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#5C5752]">
                  <ImagePlus className="h-3.5 w-3.5 text-[#BE2930]" />
                  <span>Referensi Visual</span>
                  <span className="font-mono text-[10px] font-semibold text-[#8A837A]">({grouped.images.length})</span>
                </h3>
                <span className="text-[10px] text-[#8A837A]">Klik foto untuk pratinjau penuh</span>
              </div>

              <div className="columns-2 gap-3 space-y-3 sm:columns-3 xl:columns-4">
                {grouped.images.map(({ item, url }, idx) => {
                  const { badge, label } = splitImageSlotTitle(item.title);
                  const { sourceUrl, sourceHost, restNote } = parseSourceFromNote(item.note);
                  return (
                    <article
                      key={item.id}
                      className="group break-inside-avoid overflow-hidden rounded-2xl border border-[#EAE6E0] bg-white transition-colors hover:border-[#C9C2B8]"
                    >
                      <div className="relative bg-[#F7F5F2]">
                        <button
                          type="button"
                          onClick={() => setLightboxIdx(idx)}
                          aria-label={`Buka pratinjau ${item.title}`}
                          className="block w-full cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#BE2930]"
                        >
                          <img
                            src={url}
                            alt={item.title}
                            loading="lazy"
                            className="block h-auto w-full object-cover transition-transform duration-200 group-hover:scale-[1.02]"
                          />
                        </button>
                        {badge ? (
                          <span className="pointer-events-none absolute left-2 top-2 max-w-[calc(100%-5.25rem)] truncate rounded-full bg-[#141414]/80 px-2 py-0.5 font-mono text-[9px] font-bold tracking-wide text-white sm:max-w-[calc(100%-1rem)] sm:group-hover:max-w-[calc(100%-5.25rem)] sm:group-focus-within:max-w-[calc(100%-5.25rem)]">
                            {badge}
                          </span>
                        ) : null}
                        <div className="absolute right-2 top-2 flex items-center gap-1 opacity-100 transition-opacity sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100">
                          <button
                            type="button"
                            onClick={() => setLightboxIdx(idx)}
                            aria-label={`Perbesar ${item.title}`}
                            className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-full bg-[#141414]/75 text-white hover:bg-[#141414]"
                          >
                            <Maximize2 className="h-3 w-3" />
                          </button>
                          {canManage(item.createdById) ? (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => setConfirmDeleteId(item.id)}
                              aria-label={`Hapus foto ${item.title}`}
                              className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-full bg-[#141414]/75 text-white hover:bg-[#BE2930] disabled:opacity-40"
                            >
                              <Trash2 className="h-3 w-3" />
                            </button>
                          ) : null}
                        </div>
                      </div>

                      <div className="space-y-1 p-2.5">
                        <h4 className="line-clamp-2 text-[11px] font-semibold leading-snug text-[#141414]" title={item.title}>
                          {label}
                        </h4>
                        {restNote ? (
                          <p className="line-clamp-2 text-[10px] leading-snug text-[#5C5752]">
                            {restNote}
                          </p>
                        ) : null}
                        <div className="flex items-center justify-between gap-2 pt-0.5">
                          {sourceUrl ? (
                            <a
                              href={sourceUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex min-w-0 items-center gap-1 truncate text-[10px] font-medium text-[#8E1E24] hover:underline"
                            >
                              <ExternalLink className="h-2.5 w-2.5 shrink-0" />
                              <span className="truncate">{sourceHost}</span>
                            </a>
                          ) : (
                            <span className="truncate text-[10px] text-[#8A837A]">{item.createdBy}</span>
                          )}
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            </section>
          ) : null}

          {/* 3. Notes & Links */}
          {showNotesLinks ? (
            <section aria-labelledby="mb-sec-notes" className="space-y-2.5">
              <h3 id="mb-sec-notes" className="flex items-center gap-1.5 px-0.5 text-[11px] font-bold uppercase tracking-wider text-[#5C5752]">
                <StickyNote className="h-3.5 w-3.5 text-[#BE2930]" />
                <span>Catatan &amp; Tautan</span>
                <span className="font-mono text-[10px] font-semibold text-[#8A837A]">({filteredNotesLinks.length})</span>
              </h3>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {filteredNotesLinks.map(({ item, url }) => {
                  const isLink = item.kind === "link";
                  return (
                    <article
                      key={item.id}
                      className="card-warm flex flex-col justify-between p-3.5"
                    >
                      <div className="space-y-1.5">
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex min-w-0 items-center gap-1.5">
                            {isLink ? (
                              <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-[#FCECEC] text-[#BE2930]">
                                <Link2 className="h-3 w-3" />
                              </span>
                            ) : (
                              <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-[#FEF6E4] text-[#8B420F]">
                                <StickyNote className="h-3 w-3" />
                              </span>
                            )}
                            <h4 className="truncate text-xs font-bold text-[#141414]" title={item.title}>
                              {item.title}
                            </h4>
                          </div>
                          {canManage(item.createdById) ? (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => setConfirmDeleteId(item.id)}
                              aria-label={`Hapus ${item.title}`}
                              className="shrink-0 rounded-lg p-1 text-[#8A837A] hover:bg-[#FCECEC] hover:text-[#8E1E24] disabled:opacity-40 cursor-pointer"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          ) : null}
                        </div>
                        {item.note ? (
                          <p className="whitespace-pre-line text-[11px] leading-relaxed text-[#5C5752]">
                            {item.note}
                          </p>
                        ) : null}
                        {isLink && url ? (
                          <a
                            href={url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 pt-0.5 text-[11px] font-semibold text-[#8E1E24] hover:underline break-all"
                          >
                            <ExternalLink className="h-3 w-3 shrink-0" />
                            <span>Buka Tautan</span>
                          </a>
                        ) : null}
                      </div>
                      <div className="mt-3 flex items-center gap-1.5 border-t border-[#EAE6E0] pt-2">
                        <ProfileAvatar name={item.createdBy} src={item.createdByAvatar} size="xs" />
                        <span className="truncate text-[10px] font-medium text-[#6B655E]">
                          {item.createdBy}
                        </span>
                      </div>
                    </article>
                  );
                })}
              </div>
            </section>
          ) : null}

          {/* 4. PDF Documents */}
          {showPdfs ? (
            <section aria-labelledby="mb-sec-pdfs" className="space-y-2.5">
              <h3 id="mb-sec-pdfs" className="flex items-center gap-1.5 px-0.5 text-[11px] font-bold uppercase tracking-wider text-[#5C5752]">
                <FileText className="h-3.5 w-3.5 text-[#BE2930]" />
                <span>Dokumen PDF</span>
                <span className="font-mono text-[10px] font-semibold text-[#8A837A]">({grouped.pdfs.length})</span>
              </h3>
              <div className="space-y-4">
                {grouped.pdfs.map(({ item, url }) => (
                  <article key={item.id} className="card-warm flex flex-col overflow-hidden">
                    <PdfFrameViewer
                      src={url}
                      title={item.title}
                      badge="PDF"
                      heightClass="h-[70vh] min-h-[420px] sm:min-h-[640px] max-h-[960px]"
                      actions={
                        canManage(item.createdById) ? (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => setConfirmDeleteId(item.id)}
                            aria-label={`Hapus PDF ${item.title}`}
                            className="inline-flex h-7 w-7 items-center justify-center rounded-full text-[#5C5752] hover:bg-[#FCECEC] hover:text-[#8E1E24] disabled:opacity-40 cursor-pointer"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        ) : null
                      }
                    />
                    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#EAE6E0] bg-white px-4 py-2.5">
                      <div className="min-w-0">
                        <h4 className="text-xs font-bold text-[#141414]">{item.title}</h4>
                        {item.note ? (
                          <p className="mt-0.5 text-[11px] text-[#5C5752]">{item.note}</p>
                        ) : null}
                      </div>
                      <div className="flex shrink-0 items-center gap-1.5">
                        <ProfileAvatar name={item.createdBy} src={item.createdByAvatar} size="xs" />
                        <span className="text-[10px] font-medium text-[#5C5752]">{item.createdBy}</span>
                      </div>
                    </div>
                  </article>
                ))}
              </div>
            </section>
          ) : null}
        </div>
      )}

      <ConfirmDeleteModal
        open={Boolean(confirmDeleteId)}
        title="Hapus Referensi Moodboard?"
        description="Item referensi atau dokumen moodboard yang dihapus tidak bisa dikembalikan."
        busy={busy}
        onCancel={() => setConfirmDeleteId(null)}
        onConfirm={async () => {
          if (!confirmDeleteId) return;
          await onDeleteItem(confirmDeleteId);
          setConfirmDeleteId(null);
        }}
      />

      {/* Full-viewport portal lightbox for moodboard photos */}
      {activeLightbox && mounted
        ? createPortal(
            <div
              role="dialog"
              aria-modal="true"
              aria-label={`Pratinjau ${activeLightbox.item.title}`}
              onClick={() => setLightboxIdx(null)}
              className="ai-backdrop-in fixed inset-0 z-[110] flex items-center justify-center bg-[#141414]/82 p-3 sm:p-6"
            >
              <div
                onClick={(e) => e.stopPropagation()}
                className="ai-modal-in relative flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden rounded-[24px] border border-[#EAE6E0] bg-white shadow-2xl"
              >
                <div className="flex items-center justify-between gap-3 border-b border-[#EAE6E0] px-4 py-3">
                  <div className="min-w-0">
                    <p className="truncate text-xs font-bold text-[#141414] sm:text-sm">
                      {activeLightbox.item.title}
                    </p>
                    <p className="mt-0.5 text-[10px] text-[#6B655E]">
                      Foto {(lightboxIdx ?? 0) + 1} dari {grouped.images.length}
                      {activeLbMeta?.sourceHost ? ` · ${activeLbMeta.sourceHost}` : ""}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5">
                    {activeLbMeta?.sourceUrl ? (
                      <a
                        href={activeLbMeta.sourceUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex h-8 items-center gap-1 rounded-full border border-[#EAE6E0] bg-white px-3 text-[11px] font-semibold text-[#141414] hover:bg-[#F7F5F2]"
                      >
                        <ExternalLink className="h-3 w-3" />
                        <span className="hidden sm:inline">Sumber</span>
                      </a>
                    ) : null}
                    <a
                      href={activeLightbox.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex h-8 items-center gap-1 rounded-full border border-[#EAE6E0] bg-white px-3 text-[11px] font-semibold text-[#141414] hover:bg-[#F7F5F2]"
                    >
                      <Download className="h-3 w-3" />
                      <span className="hidden sm:inline">Buka File</span>
                    </a>
                    <button
                      type="button"
                      onClick={() => setLightboxIdx(null)}
                      aria-label="Tutup pratinjau"
                      className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-full border border-[#EAE6E0] bg-white text-[#141414] hover:bg-[#FCECEC] hover:text-[#8E1E24]"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>
                </div>

                <div className="relative flex min-h-0 flex-1 items-center justify-center bg-[#F7F5F2] p-2 sm:p-4">
                  {grouped.images.length > 1 ? (
                    <button
                      type="button"
                      aria-label="Foto sebelumnya"
                      onClick={() =>
                        setLightboxIdx((cur) =>
                          cur === null ? null : (cur - 1 + grouped.images.length) % grouped.images.length,
                        )
                      }
                      className="absolute left-3 top-1/2 z-10 inline-flex h-9 w-9 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full border border-[#EAE6E0] bg-white/95 text-[#141414] shadow-md hover:bg-[#141414] hover:text-white"
                    >
                      <ChevronLeft className="h-4 w-4" />
                    </button>
                  ) : null}

                  <img
                    src={activeLightbox.url}
                    alt={activeLightbox.item.title}
                    className="mx-auto block max-h-[72vh] max-w-full rounded-xl object-contain"
                  />

                  {grouped.images.length > 1 ? (
                    <button
                      type="button"
                      aria-label="Foto berikutnya"
                      onClick={() =>
                        setLightboxIdx((cur) => (cur === null ? null : (cur + 1) % grouped.images.length))
                      }
                      className="absolute right-3 top-1/2 z-10 inline-flex h-9 w-9 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full border border-[#EAE6E0] bg-white/95 text-[#141414] shadow-md hover:bg-[#141414] hover:text-white"
                    >
                      <ChevronRight className="h-4 w-4" />
                    </button>
                  ) : null}
                </div>

                {activeLbMeta?.restNote ? (
                  <div className="border-t border-[#EAE6E0] bg-white px-4 py-2.5 text-xs text-[#5C5752]">
                    {activeLbMeta.restNote}
                  </div>
                ) : null}
              </div>
            </div>,
            document.body,
          )
        : null}

      {/* Full-viewport portal modal for AI Moodboard curation */}
      {aiModalOpen && onCurateMoodboard && mounted
        ? createPortal(
            <div
              className="ai-backdrop-in fixed inset-0 z-[110] flex items-center justify-center bg-[#141414]/55 p-4"
              role="dialog"
              aria-modal="true"
              aria-labelledby="mb-ai-modal-title"
              onClick={() => {
                if (!generatingPdf) setAiModalOpen(false);
              }}
            >
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  let targetCount: number | undefined;
                  if (aiTargetCount.trim()) {
                    const parsedCount = Number(aiTargetCount);
                    if (!Number.isInteger(parsedCount) || parsedCount < 1 || parsedCount > 30) {
                      onError("Jumlah foto referensi harus bilangan bulat antara 1 sampai 30.");
                      return;
                    }
                    targetCount = parsedCount;
                  }
                  const ok = await onCurateMoodboard(aiPrompt, targetCount, aiReplaceExisting);
                  if (ok) {
                    setAiModalOpen(false);
                    setAiPrompt("");
                    setAiTargetCount("");
                    setAiReplaceExisting(false);
                  }
                }}
                onClick={(e) => e.stopPropagation()}
                className="ai-modal-in max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-[24px] border border-[#EAE6E0] bg-white p-5 shadow-2xl"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 id="mb-ai-modal-title" className="text-sm font-bold text-[#141414]">
                      Kurasi Moodboard AI (Web-First)
                    </h3>
                    <p className="mt-0.5 text-[11px] text-[#5C5752]">
                      Mencari palet warna, catatan tipografi, dan foto referensi langsung ke papan Moodboard proyek. Ekspor PDF kapan saja lewat Export PDF.
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={generatingPdf}
                    onClick={() => setAiModalOpen(false)}
                    aria-label="Tutup modal"
                    className="rounded-lg p-1 text-[#5C5752] hover:bg-[#F7F5F2] hover:text-[#141414] disabled:opacity-40 cursor-pointer"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>

                {moodboard.length > 0 ? (
                  <div className="mt-3 rounded-xl border border-[#F6BA42]/60 bg-[#FEF6E4] px-3 py-2.5 text-[11px] text-[#7A5200]">
                    <p className="font-semibold">
                      Papan sudah berisi {grouped.images.length} foto, {grouped.palettes.length} warna, &amp; {grouped.notesAndLinks.length} catatan.
                    </p>
                    <label className="mt-2 flex cursor-pointer items-center gap-2 text-[#141414]">
                      <input
                        type="checkbox"
                        checked={aiReplaceExisting}
                        disabled={generatingPdf}
                        onChange={(e) => setAiReplaceExisting(e.target.checked)}
                        className="h-3.5 w-3.5 accent-[#BE2930]"
                      />
                      <span>Ganti item lama (kecuali PDF) setelah kurasi baru selesai</span>
                    </label>
                  </div>
                ) : null}

                <div className="mt-4 space-y-3">
                  <label className="block">
                    <span className="text-[11px] font-semibold text-[#141414]">
                      Arahan Vibe / Gaya Tambahan (Opsional)
                    </span>
                    <textarea
                      rows={3}
                      value={aiPrompt}
                      disabled={generatingPdf}
                      onChange={(e) => setAiPrompt(e.target.value)}
                      placeholder="Misal: tone hangat pagi hari, fotografi editorial jalanan, banyak pohon rindang, komposisi clean..."
                      className="mt-1 w-full rounded-xl border border-[#EAE6E0] bg-[#F7F5F2] px-3 py-2 text-xs text-[#141414] focus:border-[#BE2930] focus:bg-white focus:outline-none disabled:opacity-60"
                    />
                  </label>
                  <label className="block">
                    <span className="text-[11px] font-semibold text-[#141414]">
                      Jumlah Foto Referensi (Opsional, 1–30)
                    </span>
                    <input
                      type="number"
                      min={1}
                      max={30}
                      value={aiTargetCount}
                      disabled={generatingPdf}
                      onChange={(e) => setAiTargetCount(e.target.value)}
                      placeholder="Otomatis mengikuti jumlah scene proyek (min 5)"
                      className="mt-1 w-full rounded-xl border border-[#EAE6E0] bg-[#F7F5F2] px-3 py-2 text-xs text-[#141414] focus:border-[#BE2930] focus:bg-white focus:outline-none disabled:opacity-60"
                    />
                  </label>
                </div>

                <div className="mt-4 flex items-center justify-end gap-2">
                  <button
                    type="button"
                    disabled={generatingPdf}
                    onClick={() => setAiModalOpen(false)}
                    className="rounded-full border border-[#EAE6E0] bg-white px-4 py-2 text-xs font-semibold text-[#5C5752] hover:text-[#141414] disabled:opacity-40 cursor-pointer"
                  >
                    Batal
                  </button>
                  <button
                    type="submit"
                    disabled={generatingPdf}
                    className="inline-flex items-center gap-1.5 rounded-full bg-[#BE2930] px-4 py-2 text-xs font-semibold text-white hover:bg-[#8E1E24] disabled:opacity-60 cursor-pointer"
                  >
                    {generatingPdf ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Sparkles className="h-3.5 w-3.5" />
                    )}
                    <span>{generatingPdf ? "Mengkurasi..." : "Mulai Kurasi"}</span>
                  </button>
                </div>
              </form>
            </div>,
            document.body,
          )
        : null}
    </div>
  );
}
