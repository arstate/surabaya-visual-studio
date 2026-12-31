"use client";

import { useEffect, useState } from "react";
import {
  ClipboardPaste,
  Download,
  ExternalLink,
  FileText,
  ImagePlus,
  Link2,
  Loader2,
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
  onCurateMoodboard?: (prompt?: string, targetCount?: number) => Promise<boolean>;
  onDownloadMoodboardPdf?: () => Promise<void>;
  onDeleteItem: (itemId: string) => Promise<void>;
  onPaste: (e: React.ClipboardEvent) => void;
  onError: (msg: string) => void;
}) {
  const [dragOver, setDragOver] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [composerOpen, setComposerOpen] = useState(() => moodboard.length === 0);
  const [aiModalOpen, setAiModalOpen] = useState(false);
  const [aiPrompt, setAiPrompt] = useState("");
  const [aiTargetCount, setAiTargetCount] = useState("");

  useEffect(() => {
    if (!aiModalOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !generatingPdf) setAiModalOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [aiModalOpen, generatingPdf]);

  const [mbKind, setMbKind] = useState<MoodboardItem["kind"]>("image");
  const [mbTitle, setMbTitle] = useState("");
  const [mbUrl, setMbUrl] = useState("");
  const [mbHex, setMbHex] = useState("#BE2930");
  const [mbNote, setMbNote] = useState("");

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

  return (
    <div className="mt-5 space-y-5" onPaste={onPaste}>
      <div className="card-warm p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div>
            <h2 className="text-sm font-bold text-[#141414]">
              Moodboard Proyek ({moodboard.length})
            </h2>
            <p className="mt-0.5 text-xs text-[#5C5752]">
              Tekan <kbd className="rounded border border-[#EAE6E0] bg-[#F7F5F2] px-1.5 py-0.5 font-mono text-[10px]">Ctrl+V</kbd> untuk tempel gambar langsung.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {!isLocked ? (
              <>
                {onCurateMoodboard ? (
                  <button
                    type="button"
                    disabled={busy || generatingPdf}
                    onClick={() => setAiModalOpen(true)}
                    className="inline-flex items-center gap-1.5 rounded-full bg-[#141414] px-3.5 py-2 text-[11px] font-semibold text-white hover:bg-[#333333] disabled:opacity-50 cursor-pointer"
                  >
                    {generatingPdf ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin text-[#F6BA42]" />
                    ) : (
                      <Sparkles className="h-3.5 w-3.5 text-[#F6BA42]" />
                    )}
                    <span>{generatingPdf ? "Mengkurasi..." : "Kurasi Moodboard AI"}</span>
                  </button>
                ) : null}
                {onDownloadMoodboardPdf ? (
                  <button
                    type="button"
                    disabled={busy || downloadingPdf || moodboard.length === 0}
                    onClick={() => void onDownloadMoodboardPdf()}
                    className="inline-flex items-center gap-1.5 rounded-full border border-[#EAE6E0] bg-white px-3.5 py-2 text-[11px] font-semibold text-[#141414] hover:border-[#BE2930] hover:text-[#BE2930] disabled:opacity-50 cursor-pointer"
                  >
                    {downloadingPdf ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Download className="h-3.5 w-3.5" />
                    )}
                    <span>{downloadingPdf ? "Membuat PDF..." : "Download PDF"}</span>
                  </button>
                ) : null}
                <label
                  className={`inline-flex items-center gap-1.5 rounded-full border border-[#EAE6E0] bg-white px-3.5 py-2 text-[11px] font-semibold text-[#141414] ${
                    busy
                      ? "cursor-not-allowed opacity-50"
                      : "cursor-pointer hover:border-[#BE2930] hover:text-[#BE2930]"
                  }`}
                >
                  {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <FileText className="h-3.5 w-3.5" />}
                  <span>Unggah PDF</span>
                  <input
                    type="file"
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
                <button
                  type="button"
                  onClick={() => setComposerOpen((v) => !v)}
                  className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-2 text-[11px] font-semibold transition-colors cursor-pointer ${
                    composerOpen
                      ? "border border-[#EAE6E0] bg-[#F7F5F2] text-[#141414]"
                      : "bg-[#BE2930] text-white hover:bg-[#8E1E24]"
                  }`}
                >
                  <Plus className={`h-3.5 w-3.5 transition-transform ${composerOpen ? "rotate-45" : ""}`} />
                  <span>{composerOpen ? "Tutup Form" : "Tambah Item"}</span>
                </button>
              </>
            ) : null}
            <CopyButton text={waSummary} label="Salin Ringkasan WA" variant="dark" />
          </div>
        </div>

        {!isLocked && composerOpen ? (
          <div className="mt-4 space-y-3 border-t border-[#EAE6E0] pt-4">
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
              <div className="flex items-center gap-2.5 min-w-0">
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
                <input
                  required
                  value={mbTitle}
                  onChange={(e) => setMbTitle(e.target.value)}
                  placeholder="Judul referensi (mis. Komposisi Grid / Warna Hangat)..."
                  className="rounded-xl border border-[#EAE6E0] bg-[#F7F5F2] px-3 py-2 text-xs text-[#141414] focus:border-[#BE2930] focus:bg-white focus:outline-none"
                />
                {mbKind === "image" || mbKind === "link" || mbKind === "pdf" ? (
                  <input
                    required
                    type="url"
                    value={mbUrl}
                    onChange={(e) => setMbUrl(e.target.value)}
                    placeholder={
                      mbKind === "image"
                        ? "https://.../gambar.jpg"
                        : mbKind === "pdf"
                          ? "https://.../moodboard.pdf"
                          : "https://figma.com/..."
                    }
                    className="rounded-xl border border-[#EAE6E0] bg-[#F7F5F2] px-3 py-2 text-xs text-[#141414] focus:border-[#BE2930] focus:bg-white focus:outline-none"
                  />
                ) : mbKind === "palette" ? (
                  <ColorPickerPopover
                    value={mbHex}
                    onChange={(nextHex) => setMbHex(nextHex)}
                    onPickName={(pickedName) => {
                      if (!mbTitle.trim()) setMbTitle(pickedName);
                    }}
                    recentColors={moodboard
                      .filter((m) => m.kind === "palette" && m.hex)
                      .map((m) => m.hex as string)}
                    disabled={busy}
                  />
                ) : (
                  <input
                    value={mbNote}
                    onChange={(e) => setMbNote(e.target.value)}
                    placeholder="Catatan arahan visual..."
                    className="rounded-xl border border-[#EAE6E0] bg-[#F7F5F2] px-3 py-2 text-xs text-[#141414] focus:border-[#BE2930] focus:bg-white focus:outline-none"
                  />
                )}
              </div>

              {mbKind !== "note" ? (
                <input
                  value={mbNote}
                  onChange={(e) => setMbNote(e.target.value)}
                  placeholder="Catatan singkat (opsional)..."
                  className="w-full rounded-xl border border-[#EAE6E0] bg-[#F7F5F2] px-3 py-2 text-xs text-[#141414] focus:border-[#BE2930] focus:bg-white focus:outline-none"
                />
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
        <div className="card-warm p-8 text-center text-xs text-[#5C5752]">
          Belum ada referensi moodboard. Tekan <strong>Ctrl+V</strong> setelah menyalin gambar dari internet, atau tambahkan palet/tautan di atas.
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {moodboard.map((item) => {
            const safeUrl =
              item.url && (item.url.startsWith("/api/media/") || Boolean(safeExternalUrl(item.url)))
                ? item.url
                : null;
            const isPdf = item.kind === "pdf" || isPdfItemUrl(safeUrl);
            if (isPdf && safeUrl) {
              return (
                <article key={item.id} className="card-warm flex flex-col overflow-hidden sm:col-span-2 lg:col-span-3">
                  <PdfFrameViewer
                    src={safeUrl}
                    title={item.title}
                    badge="PDF"
                    heightClass="h-[70vh] min-h-[420px] sm:min-h-[720px] max-h-[1040px]"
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
                      <h3 className="text-xs font-bold text-[#141414]">{item.title}</h3>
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
              );
            }
            const isFullWidthImage = item.kind === "image" && Boolean(safeUrl);
            return (
              <article
                key={item.id}
                className={`card-warm flex flex-col overflow-hidden ${isFullWidthImage ? "sm:col-span-2 lg:col-span-3" : ""}`}
              >
                {item.kind === "image" && safeUrl ? (
                  <a
                    href={safeUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    title="Buka gambar penuh di tab baru"
                    className="block w-full overflow-hidden bg-[#F7F5F2]"
                  >
                    <img
                      src={safeUrl}
                      alt={item.title}
                      className="mx-auto block h-auto max-h-[82vh] w-full object-contain"
                      loading="lazy"
                    />
                  </a>
                ) : item.kind === "palette" && item.hex ? (
                  <div
                    className="flex h-28 w-full items-end p-3"
                    style={{ backgroundColor: item.hex }}
                  >
                    <span className="rounded-full bg-[#141414]/80 px-2.5 py-0.5 font-mono text-[11px] font-semibold text-white">
                      {item.hex}
                    </span>
                  </div>
                ) : (
                  <div className="flex h-20 items-center gap-2 border-b border-[#EAE6E0] bg-[#F7F5F2] px-4 text-xs font-semibold text-[#5C5752]">
                    {item.kind === "link" ? <Link2 className="h-4 w-4 text-[#BE2930]" /> : <StickyNote className="h-4 w-4 text-[#F6BA42]" />}
                    <span className="uppercase tracking-wider text-[10px]">
                      {item.kind === "link" ? "Tautan Referensi" : "Catatan Visual"}
                    </span>
                  </div>
                )}

                <div className="flex flex-1 flex-col justify-between p-4">
                  <div>
                    <h3 className="text-xs font-bold text-[#141414]">{item.title}</h3>
                    {item.note ? (
                      <p className="mt-1 whitespace-pre-line text-[11px] leading-relaxed text-[#5C5752]">
                        {item.note}
                      </p>
                    ) : null}
                    {item.kind === "link" && safeUrl ? (
                      <a
                        href={safeUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="mt-2 inline-flex items-center gap-1 text-[11px] font-semibold text-[#8E1E24] hover:underline break-all"
                      >
                        <ExternalLink className="h-3 w-3 shrink-0" />
                        <span>Buka Tautan</span>
                      </a>
                    ) : null}
                  </div>

                  <div className="mt-3 flex items-center justify-between gap-2 border-t border-[#EAE6E0] pt-2.5">
                    <div className="flex min-w-0 items-center gap-1.5">
                      <ProfileAvatar name={item.createdBy} src={item.createdByAvatar} size="xs" />
                      <span className="truncate text-[10px] font-medium text-[#5C5752]">
                        {item.createdBy}
                      </span>
                    </div>
                    {canManage(item.createdById) ? (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => setConfirmDeleteId(item.id)}
                        aria-label="Hapus item moodboard"
                        className="rounded-lg p-1 text-[#5C5752] hover:bg-[#FCECEC] hover:text-[#8E1E24] disabled:opacity-40 cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    ) : null}
                  </div>
                </div>
              </article>
            );
          })}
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

      {aiModalOpen && onCurateMoodboard ? (
        <div
          className="ai-backdrop-in fixed inset-0 z-50 flex items-center justify-center bg-[#141414]/45 p-4"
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
              const ok = await onCurateMoodboard(aiPrompt, targetCount);
              if (ok) {
                setAiModalOpen(false);
                setAiPrompt("");
                setAiTargetCount("");
              }
            }}
            onClick={(e) => e.stopPropagation()}
            className="ai-modal-in max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-[24px] border border-[#EAE6E0] bg-white p-5 shadow-xl"
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 id="mb-ai-modal-title" className="text-sm font-bold text-[#141414]">
                  Kurasi Moodboard AI (Web-First)
                </h3>
                <p className="mt-0.5 text-[11px] text-[#5C5752]">
                  Mencari &amp; mengkurasi palet warna, tipografi, serta foto referensi langsung ke papan Moodboard proyek. Ekspor PDF kapan saja lewat tombol Download PDF.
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
        </div>
      ) : null}
    </div>
  );
}
