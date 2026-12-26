"use client";

import { useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  Check,
  Download,
  ExternalLink,
  FileText,
  ImagePlus,
  Loader2,
  Plus,
  Trash2,
} from "lucide-react";
import { CopyButton } from "@/components/ui/CopyButton";
import { ProfileAvatar } from "@/components/ui/ProfileAvatar";
import { safeExternalUrl } from "@/lib/format";
import {
  formatDurationTotal,
  isPdfItemUrl,
  pdfDownloadUrl,
  sceneStatusLabel,
  sceneStatusStyle,
} from "./board-utils";
import type { StoryboardScene } from "@/types/studio";

export function StoryboardSection({
  storyboard,
  waSummary,
  busy,
  isLocked,
  canManage,
  onUploadFile,
  onAddScene,
  onPatchScene,
  onDeleteScene,
  onPaste,
  onError,
}: {
  storyboard: StoryboardScene[];
  waSummary: string;
  busy: boolean;
  isLocked: boolean;
  canManage: (createdById?: string) => boolean;
  onUploadFile: (file: File, opts?: { sceneId?: string; title?: string; note?: string; durationSec?: number; visual?: string; onScreenText?: string; voiceover?: string }) => Promise<void>;
  onAddScene: (payload: {
    title: string;
    durationSec: number;
    visual: string;
    onScreenText?: string;
    voiceover?: string;
    frameUrl?: string;
  }) => Promise<boolean>;
  onPatchScene: (
    sceneId: string,
    patch: { move?: "up" | "down"; status?: StoryboardScene["status"]; frameUrl?: string },
  ) => Promise<void>;
  onDeleteScene: (sceneId: string) => Promise<void>;
  onPaste: (e: React.ClipboardEvent) => void;
  onError: (msg: string) => void;
}) {
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [composerOpen, setComposerOpen] = useState(() => storyboard.length === 0);

  const [sbTitle, setSbTitle] = useState("");
  const [sbDuration, setSbDuration] = useState("4");
  const [sbVisual, setSbVisual] = useState("");
  const [sbOnScreen, setSbOnScreen] = useState("");
  const [sbVoiceover, setSbVoiceover] = useState("");
  const [sbFrameUrl, setSbFrameUrl] = useState("");

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!sbTitle.trim() || !sbVisual.trim()) {
      onError("Judul scene dan deskripsi visual wajib diisi.");
      return;
    }
    const ok = await onAddScene({
      title: sbTitle.trim(),
      durationSec: Math.max(0.5, Math.min(300, Number(sbDuration) || 3)),
      visual: sbVisual.trim(),
      onScreenText: sbOnScreen.trim() || undefined,
      voiceover: sbVoiceover.trim() || undefined,
      frameUrl: sbFrameUrl.trim() || undefined,
    });
    if (ok) {
      setSbTitle("");
      setSbVisual("");
      setSbOnScreen("");
      setSbVoiceover("");
      setSbFrameUrl("");
      setComposerOpen(false);
    }
  };

  return (
    <div className="mt-5 space-y-5" onPaste={onPaste}>
      <div className="card-warm p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div>
            <h2 className="text-sm font-bold text-[#141414]">
              Storyboard ({storyboard.filter((s) => s.kind !== "pdf").length} scene
              {storyboard.some((s) => s.kind === "pdf")
                ? ` · ${storyboard.filter((s) => s.kind === "pdf").length} PDF`
                : ""}
              {" · "}Total {formatDurationTotal(storyboard)})
            </h2>
            <p className="mt-0.5 text-xs text-[#5C5752]">
              Susun urutan adegan, durasi, teks layar, dan VO. Tekan <kbd className="rounded border border-[#EAE6E0] bg-[#F7F5F2] px-1.5 py-0.5 font-mono text-[10px]">Ctrl+V</kbd> pada scene untuk tempel frame.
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
                      if (f) {
                        void onUploadFile(f, {
                          title: sbTitle.trim() || undefined,
                          note: sbVisual.trim() || undefined,
                          durationSec: Number(sbDuration) || 4,
                          visual: sbVisual.trim(),
                          onScreenText: sbOnScreen.trim(),
                          voiceover: sbVoiceover.trim(),
                        });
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
                  <span>{composerOpen ? "Tutup Form" : "Tambah Scene"}</span>
                </button>
              </>
            ) : null}
            <CopyButton text={waSummary} label="Salin Ringkasan WA" variant="dark" />
          </div>
        </div>

        {!isLocked && composerOpen ? (
          <form onSubmit={handleSubmit} className="mt-4 space-y-2.5 border-t border-[#EAE6E0] pt-4">
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-[minmax(0,1fr)_104px]">
              <input
                required
                value={sbTitle}
                onChange={(e) => setSbTitle(e.target.value)}
                placeholder="Judul scene (mis. Hook Pembuka / Aerial Tugu Pahlawan)..."
                className="rounded-xl border border-[#EAE6E0] bg-[#F7F5F2] px-3 py-2 text-xs text-[#141414] focus:border-[#BE2930] focus:bg-white focus:outline-none"
              />
              <label className="flex items-center gap-1.5 rounded-xl border border-[#EAE6E0] bg-[#F7F5F2] px-3 py-2 text-xs">
                <input
                  type="number"
                  min={0.5}
                  max={300}
                  step={0.5}
                  value={sbDuration}
                  onChange={(e) => setSbDuration(e.target.value)}
                  className="w-full bg-transparent font-mono text-xs text-[#141414] focus:outline-none"
                />
                <span className="text-[11px] font-medium text-[#5C5752]">dtk</span>
              </label>
            </div>

            <textarea
              required
              rows={2}
              value={sbVisual}
              onChange={(e) => setSbVisual(e.target.value)}
              placeholder="Deskripsi visual / shot / pergerakan kamera..."
              className="w-full rounded-xl border border-[#EAE6E0] bg-[#F7F5F2] p-3 text-xs text-[#141414] focus:border-[#BE2930] focus:bg-white focus:outline-none"
            />

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <input
                value={sbOnScreen}
                onChange={(e) => setSbOnScreen(e.target.value)}
                placeholder="Teks di layar (opsional)..."
                className="rounded-xl border border-[#EAE6E0] bg-[#F7F5F2] px-3 py-2 text-xs text-[#141414] focus:border-[#BE2930] focus:bg-white focus:outline-none"
              />
              <input
                value={sbVoiceover}
                onChange={(e) => setSbVoiceover(e.target.value)}
                placeholder="Narasi / Voiceover (opsional)..."
                className="rounded-xl border border-[#EAE6E0] bg-[#F7F5F2] px-3 py-2 text-xs text-[#141414] focus:border-[#BE2930] focus:bg-white focus:outline-none"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <input
                type="url"
                value={sbFrameUrl}
                onChange={(e) => setSbFrameUrl(e.target.value)}
                placeholder="URL gambar frame opsional (https://...) atau paste gambar..."
                className="min-w-[200px] flex-1 rounded-xl border border-[#EAE6E0] bg-[#F7F5F2] px-3 py-2 text-xs text-[#141414] focus:border-[#BE2930] focus:bg-white focus:outline-none"
              />
              <button
                type="submit"
                disabled={busy}
                className="inline-flex items-center gap-1.5 rounded-full bg-[#BE2930] px-4 py-2 text-xs font-semibold text-white hover:bg-[#8E1E24] disabled:opacity-50 cursor-pointer"
              >
                {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Plus className="h-3.5 w-3.5" />}
                <span>Tambah Scene</span>
              </button>
            </div>
          </form>
        ) : null}
      </div>

      {storyboard.length === 0 ? (
        <div className="card-warm p-8 text-center text-xs text-[#5C5752]">
          Belum ada scene storyboard. Tambahkan scene pertama di atas atau tempel gambar frame dengan <strong>Ctrl+V</strong>.
        </div>
      ) : (
        <div className="space-y-3">
          {storyboard.map((scene, idx) => {
            const safeFrame =
              scene.frameUrl && (scene.frameUrl.startsWith("/api/media/") || Boolean(safeExternalUrl(scene.frameUrl)))
                ? scene.frameUrl
                : null;
            const editable = canManage(scene.createdById);
            const isPdfScene = scene.kind === "pdf" || isPdfItemUrl(safeFrame);
            if (isPdfScene && safeFrame) {
              return (
                <article key={scene.id} className="card-warm overflow-hidden">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#EAE6E0] bg-white px-4 py-3">
                    <div className="flex min-w-0 items-center gap-2">
                      <span className="rounded-full bg-[#141414] px-2 py-0.5 font-mono text-[10px] font-bold text-white">
                        S{String(scene.order).padStart(2, "0")}
                      </span>
                      <FileText className="h-4 w-4 shrink-0 text-[#BE2930]" />
                      <h3 className="truncate text-sm font-bold text-[#141414]">{scene.title}</h3>
                      <span className="rounded-full bg-[#FCECEC] px-2 py-0.5 text-[10px] font-semibold text-[#8E1E24]">
                        PDF
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <a
                        href={safeFrame}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 rounded-full border border-[#EAE6E0] bg-white px-2.5 py-1 text-[10px] font-semibold text-[#141414] hover:bg-[#F7F5F2]"
                      >
                        <ExternalLink className="h-3 w-3" />
                        <span>Buka Tab</span>
                      </a>
                      <a
                        href={pdfDownloadUrl(safeFrame, scene.title)}
                        download
                        className="inline-flex items-center gap-1 rounded-full bg-[#141414] px-2.5 py-1 text-[10px] font-semibold text-white hover:bg-[#333333]"
                      >
                        <Download className="h-3 w-3" />
                        <span>Unduh PDF</span>
                      </a>
                      {editable ? (
                        <>
                          <button
                            type="button"
                            disabled={busy || idx === 0}
                            onClick={() => void onPatchScene(scene.id, { move: "up" })}
                            aria-label="Naikkan urutan"
                            className="inline-flex h-7 w-7 items-center justify-center rounded-full border border-[#EAE6E0] bg-white text-[#141414] hover:bg-[#F7F5F2] disabled:opacity-40 cursor-pointer"
                          >
                            <ArrowUp className="h-3 w-3" />
                          </button>
                          <button
                            type="button"
                            disabled={busy || idx === storyboard.length - 1}
                            onClick={() => void onPatchScene(scene.id, { move: "down" })}
                            aria-label="Turunkan urutan"
                            className="inline-flex h-7 w-7 items-center justify-center rounded-full border border-[#EAE6E0] bg-white text-[#141414] hover:bg-[#F7F5F2] disabled:opacity-40 cursor-pointer"
                          >
                            <ArrowDown className="h-3 w-3" />
                          </button>
                          {confirmDeleteId === scene.id ? (
                            <span className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => void onDeleteScene(scene.id).then(() => setConfirmDeleteId(null))}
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
                            </span>
                          ) : (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => setConfirmDeleteId(scene.id)}
                              aria-label="Hapus PDF storyboard"
                              className="inline-flex h-7 w-7 items-center justify-center rounded-full text-[#5C5752] hover:bg-[#FCECEC] hover:text-[#8E1E24] disabled:opacity-40 cursor-pointer"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </>
                      ) : null}
                    </div>
                  </div>
                  <iframe
                    src={`${safeFrame}#toolbar=1&view=FitH`}
                    title={scene.title}
                    className="h-[520px] w-full bg-white"
                  />
                </article>
              );
            }
            return (
              <article
                key={scene.id}
                onPaste={(e) => {
                  if (isLocked) return;
                  const items = Array.from(e.clipboardData?.items || []);
                  const imgItem = items.find((it) => it.type.startsWith("image/"));
                  if (!imgItem) return;
                  const f = imgItem.getAsFile();
                  if (!f) return;
                  e.preventDefault();
                  e.stopPropagation();
                  void onUploadFile(f, { sceneId: scene.id });
                }}
                className="card-warm p-4"
              >
                <div className="flex flex-col gap-4 md:flex-row">
                  <div className="relative aspect-video w-full shrink-0 overflow-hidden rounded-xl border border-[#EAE6E0] bg-[#141414] md:w-52">
                    {safeFrame ? (
                      <img src={safeFrame} alt={scene.title} className="h-full w-full object-cover" loading="lazy" />
                    ) : (
                      <div className="flex h-full flex-col items-center justify-center gap-1 p-3 text-center text-[11px] text-[#A8A39B]">
                        <ImagePlus className="h-5 w-5 text-[#F6BA42]" />
                        <span>Belum ada frame · Ctrl+V di card ini</span>
                      </div>
                    )}
                    <span className="absolute left-2 top-2 rounded-full bg-[#141414]/85 px-2 py-0.5 font-mono text-[10px] font-bold text-white">
                      S{String(scene.order).padStart(2, "0")} · {scene.durationSec}d
                    </span>
                  </div>

                  <div className="flex min-w-0 flex-1 flex-col justify-between gap-3">
                    <div>
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <h3 className="text-sm font-bold text-[#141414]">{scene.title}</h3>
                        <span className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[10px] font-semibold ${sceneStatusStyle(scene.status)}`}>
                          {scene.status === "siap" ? <Check className="h-3 w-3" /> : null}
                          <span>{sceneStatusLabel(scene.status)}</span>
                        </span>
                      </div>
                      <p className="mt-1 whitespace-pre-line text-xs leading-relaxed text-[#141414]">
                        {scene.visual}
                      </p>
                      <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
                        {scene.onScreenText ? (
                          <div className="rounded-lg border border-[#EAE6E0] bg-[#F7F5F2] px-2.5 py-1.5 text-[11px]">
                            <span className="font-semibold text-[#5C5752]">Teks Layar:</span>{" "}
                            <span className="text-[#141414]">{scene.onScreenText}</span>
                          </div>
                        ) : null}
                        {scene.voiceover ? (
                          <div className="rounded-lg border border-[#EAE6E0] bg-[#F7F5F2] px-2.5 py-1.5 text-[11px]">
                            <span className="font-semibold text-[#5C5752]">VO:</span>{" "}
                            <span className="text-[#141414]">{scene.voiceover}</span>
                          </div>
                        ) : null}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#EAE6E0] pt-2.5">
                      <div className="flex items-center gap-1.5">
                        <ProfileAvatar name={scene.createdBy} src={scene.createdByAvatar} size="xs" />
                        <span className="text-[10px] font-medium text-[#5C5752]">{scene.createdBy}</span>
                      </div>
                      {editable ? (
                        <div className="flex flex-wrap items-center gap-1.5">
                          <label className="inline-flex cursor-pointer items-center gap-1 rounded-full border border-[#EAE6E0] bg-[#F7F5F2] px-2.5 py-1 text-[10px] font-semibold text-[#141414] hover:bg-white">
                            <ImagePlus className="h-3 w-3" />
                            <span>{safeFrame ? "Ganti Frame" : "Unggah Frame"}</span>
                            <input
                              type="file"
                              accept="image/png,image/jpeg,image/webp,image/gif"
                              disabled={busy}
                              className="sr-only"
                              onChange={(e) => {
                                const f = e.target.files?.[0];
                                if (f) void onUploadFile(f, { sceneId: scene.id });
                                e.target.value = "";
                              }}
                            />
                          </label>
                          <button
                            type="button"
                            disabled={busy || idx === 0}
                            onClick={() => void onPatchScene(scene.id, { move: "up" })}
                            aria-label="Naikkan urutan"
                            className="inline-flex h-7 w-7 items-center justify-center rounded-full border border-[#EAE6E0] bg-white text-[#141414] hover:bg-[#F7F5F2] disabled:opacity-40 cursor-pointer"
                          >
                            <ArrowUp className="h-3 w-3" />
                          </button>
                          <button
                            type="button"
                            disabled={busy || idx === storyboard.length - 1}
                            onClick={() => void onPatchScene(scene.id, { move: "down" })}
                            aria-label="Turunkan urutan"
                            className="inline-flex h-7 w-7 items-center justify-center rounded-full border border-[#EAE6E0] bg-white text-[#141414] hover:bg-[#F7F5F2] disabled:opacity-40 cursor-pointer"
                          >
                            <ArrowDown className="h-3 w-3" />
                          </button>
                          {(["draft", "siap", "revisi"] as const).map((st) => (
                            <button
                              key={st}
                              type="button"
                              disabled={busy || scene.status === st}
                              onClick={() => void onPatchScene(scene.id, { status: st })}
                              className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold cursor-pointer ${
                                scene.status === st
                                  ? "border-[#141414] bg-[#141414] text-white"
                                  : "border-[#EAE6E0] bg-white text-[#5C5752] hover:text-[#141414]"
                              }`}
                            >
                              {sceneStatusLabel(st)}
                            </button>
                          ))}
                          {confirmDeleteId === scene.id ? (
                            <span className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => void onDeleteScene(scene.id).then(() => setConfirmDeleteId(null))}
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
                            </span>
                          ) : (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => setConfirmDeleteId(scene.id)}
                              aria-label="Hapus scene"
                              className="inline-flex h-7 w-7 items-center justify-center rounded-full text-[#5C5752] hover:bg-[#FCECEC] hover:text-[#8E1E24] disabled:opacity-40 cursor-pointer"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      ) : null}
                    </div>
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
