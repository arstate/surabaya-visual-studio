"use client";

import { useState } from "react";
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
  StickyNote,
  Trash2,
  Upload,
} from "lucide-react";
import { ColorPickerPopover } from "@/components/ui/ColorPickerPopover";
import { CopyButton } from "@/components/ui/CopyButton";
import { ProfileAvatar } from "@/components/ui/ProfileAvatar";
import { safeExternalUrl } from "@/lib/format";
import { isPdfItemUrl, pdfDownloadUrl } from "./board-utils";
import type { MoodboardItem } from "@/types/studio";

export function MoodboardSection({
  moodboard,
  waSummary,
  busy,
  isLocked,
  canManage,
  onUploadFile,
  onAddItem,
  onDeleteItem,
  onPaste,
  onError,
}: {
  moodboard: MoodboardItem[];
  waSummary: string;
  busy: boolean;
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
  onDeleteItem: (itemId: string) => Promise<void>;
  onPaste: (e: React.ClipboardEvent) => void;
  onError: (msg: string) => void;
}) {
  const [dragOver, setDragOver] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [composerOpen, setComposerOpen] = useState(() => moodboard.length === 0);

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
                <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-[#EAE6E0] bg-white px-3.5 py-2 text-[11px] font-semibold text-[#141414] hover:border-[#BE2930] hover:text-[#BE2930]">
                  {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <FileText className="h-3.5 w-3.5" />}
                  <span>Unggah PDF</span>
                  <input
                    type="file"
                    accept="application/pdf,.pdf"
                    disabled={busy}
                    className="sr-only"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) void onUploadFile(f, { title: mbTitle.trim() || undefined, note: mbNote.trim() || undefined });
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
            return (
              <article
                key={item.id}
                className={`card-warm flex flex-col overflow-hidden ${isPdf ? "sm:col-span-2 lg:col-span-3" : ""}`}
              >
                {isPdf && safeUrl ? (
                  <div className="border-b border-[#EAE6E0] bg-[#F7F5F2]">
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#EAE6E0] bg-white px-4 py-2.5">
                      <div className="flex items-center gap-2 min-w-0">
                        <FileText className="h-4 w-4 shrink-0 text-[#BE2930]" />
                        <span className="truncate text-xs font-bold text-[#141414]">{item.title}</span>
                        <span className="rounded-full bg-[#FCECEC] px-2 py-0.5 text-[10px] font-semibold text-[#8E1E24]">
                          PDF
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <a
                          href={safeUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 rounded-full border border-[#EAE6E0] bg-white px-2.5 py-1 text-[10px] font-semibold text-[#141414] hover:bg-[#F7F5F2]"
                        >
                          <ExternalLink className="h-3 w-3" />
                          <span>Buka Tab</span>
                        </a>
                        <a
                          href={pdfDownloadUrl(safeUrl, item.title)}
                          download
                          className="inline-flex items-center gap-1 rounded-full bg-[#141414] px-2.5 py-1 text-[10px] font-semibold text-white hover:bg-[#333333]"
                        >
                          <Download className="h-3 w-3" />
                          <span>Unduh PDF</span>
                        </a>
                      </div>
                    </div>
                    <iframe
                      src={`${safeUrl}#toolbar=1&view=FitH`}
                      title={item.title}
                      className="h-[460px] w-full bg-white"
                    />
                  </div>
                ) : item.kind === "image" && safeUrl ? (
                  <div className="aspect-[4/3] w-full overflow-hidden bg-[#141414]">
                    <img
                      src={safeUrl}
                      alt={item.title}
                      className="h-full w-full object-cover"
                      loading="lazy"
                    />
                  </div>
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
                      confirmDeleteId === item.id ? (
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => {
                              void onDeleteItem(item.id).then(() => setConfirmDeleteId(null));
                            }}
                            className="rounded-full bg-[#BE2930] px-2 py-0.5 text-[10px] font-semibold text-white cursor-pointer"
                          >
                            Hapus
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="rounded-full border border-[#EAE6E0] px-2 py-0.5 text-[10px] font-semibold text-[#5C5752] cursor-pointer"
                          >
                            Batal
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => setConfirmDeleteId(item.id)}
                          aria-label="Hapus item moodboard"
                          className="rounded-lg p-1 text-[#5C5752] hover:bg-[#FCECEC] hover:text-[#8E1E24] disabled:opacity-40 cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )
                    ) : null}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
