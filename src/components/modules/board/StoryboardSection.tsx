"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import {
  ArrowDown,
  ArrowUp,
  Check,
  FileText,
  ImagePlus,
  LayoutGrid,
  Loader2,
  Plus,
  Sparkles,
  Table2,
  Trash2,
  Wand2,
  X,
} from "lucide-react";
import { CopyButton } from "@/components/ui/CopyButton";
import { CustomDropdown } from "@/components/ui/CustomDropdown";
import { ProfileAvatar } from "@/components/ui/ProfileAvatar";
import { ConfirmDeleteModal } from "@/components/ui/ConfirmDeleteModal";
import { safeExternalUrl } from "@/lib/format";
import { PdfFrameViewer } from "./PdfFrameViewer";
import { ShotlistTableView, type ShotlistRowPatch } from "./ShotlistTableView";
import {
  formatDurationTotal,
  formatSingleDuration,
  isPdfItemUrl,
  sceneStatusLabel,
  sceneStatusStyle,
} from "./board-utils";
import type { StoryboardScene } from "@/types/studio";

const IMAGE_MODEL_OPTIONS = [
  { id: "auto", label: "Auto (Kombo Rotasi)" },
  { id: "gemini-3.1-flash-lite-image", label: "Nano Banana 2 Lite (Cepat)" },
  { id: "gemini-nano-banana-2.1", label: "Nano Banana 2.1" },
  { id: "gemini-3.1-flash-image", label: "Nano Banana 2" },
  { id: "gemini-nano-banana-3", label: "Nano Banana 3" },
  { id: "gemini-2.5-flash-image", label: "Nano Banana 2.5" },
  { id: "gemini-3-pro-image", label: "Nano Banana Pro" },
] as const;

const IMAGE_STYLE_OPTIONS = [
  { id: "storyboard", label: "Sketsa Coretan (Stickman)" },
  { id: "free", label: "Free Style" },
  { id: "editorial", label: "Foto Editorial @surabaya" },
  { id: "flat", label: "Ilustrasi Flat GSM" },
] as const;

export function StoryboardSection({
  storyboard,
  projectFormat = "4:5",
  waSummary,
  busy,
  downloadingPdf = false,
  generatingIds = {},
  revisingMode = null,
  isLocked,
  canManage,
  onUploadFile,
  onAddScene,
  onPatchScene,
  onDeleteScene,
  onGenerateVisual,
  onReviseWithAi,
  onDownloadShotlistPdf,
  onPaste,
  onError,
}: {
  storyboard: StoryboardScene[];
  projectFormat?: "4:5" | "9:16";
  waSummary: string;
  busy: boolean;
  downloadingPdf?: boolean;
  generatingIds?: Record<string, string>;
  revisingMode?: "storyboard" | "brief" | "shotlist" | null;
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
    sceneNumber?: number;
    shotNumber?: number;
    extInt?: "EXT" | "INT";
    sound?: boolean;
  }) => Promise<boolean>;
  onPatchScene: (sceneId: string, patch: ShotlistRowPatch) => Promise<boolean>;
  onDeleteScene: (sceneId: string) => Promise<void>;
  onGenerateVisual?: (payload: {
    sceneId: string;
    prompt: string;
    model: string;
    style: "free" | "storyboard" | "editorial" | "flat";
    aspect: "4:5" | "9:16" | "1:1" | "16:9";
  }) => Promise<boolean>;
  onReviseWithAi?: (
    target: "storyboard" | "brief" | "shotlist",
    prompt: string,
    opts?: { syncStoryboard?: boolean; targetDurationSec?: number | null; writeMode?: "replace" | "append" },
  ) => Promise<boolean>;
  onDownloadShotlistPdf?: () => Promise<void>;
  onPaste: (e: React.ClipboardEvent) => void;
  onError: (msg: string) => void;
}) {
  const [viewMode, setViewMode] = useState<"cards" | "shotlist">("cards");
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [composerOpen, setComposerOpen] = useState(() => storyboard.length === 0);
  const [visualModalScene, setVisualModalScene] = useState<StoryboardScene | null>(null);
  const [visualPrompt, setVisualPrompt] = useState("");
  const [visualModel, setVisualModel] = useState<string>("auto");
  const [visualStyle, setVisualStyle] = useState<"free" | "storyboard" | "editorial" | "flat">("storyboard");
  const [visualAspect, setVisualAspect] = useState<"4:5" | "9:16" | "1:1" | "16:9">(projectFormat);
  const [reviseModal, setReviseModal] = useState<"storyboard" | "brief" | "shotlist" | null>(null);
  const [revisePrompt, setRevisePrompt] = useState("");
  const [reviseSyncSb, setReviseSyncSb] = useState(true);
  const [reviseTargetDur, setReviseTargetDur] = useState("");
  const [reviseWriteMode, setReviseWriteMode] = useState<"replace" | "append">("replace");

  useEffect(() => {
    if (!visualModalScene && !reviseModal) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (visualModalScene && !generatingIds[visualModalScene.id]) setVisualModalScene(null);
      else if (reviseModal && !revisingMode) setReviseModal(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [visualModalScene, reviseModal, revisingMode, generatingIds]);

  const openVisualModal = (scene: StoryboardScene) => {
    setVisualModalScene(scene);
    setVisualPrompt(scene.visual || scene.title);
    setVisualAspect(projectFormat);
  };

  const handleGenerateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!visualModalScene || !onGenerateVisual) return;
    const targetScene = visualModalScene;
    const promptVal = visualPrompt.trim() || targetScene.visual || targetScene.title;
    const ok = await onGenerateVisual({
      sceneId: targetScene.id,
      prompt: promptVal,
      model: visualModel,
      style: visualStyle,
      aspect: visualAspect,
    });
    if (ok) {
      setVisualModalScene(null);
    }
  };

  const handleReviseSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reviseModal || !onReviseWithAi) return;
    if (revisePrompt.trim().length < 3) {
      onError("Tulis instruksi revisi minimal 3 karakter.");
      return;
    }
    let parsedDur: number | null = null;
    if (reviseTargetDur.trim()) {
      const n = Number(reviseTargetDur.trim().replace(",", "."));
      if (!Number.isFinite(n) || n < 1 || n > 86_400) {
        onError("Target durasi harus antara 1 sampai 86.400 detik (24 jam).");
        return;
      }
      parsedDur = n;
    }
    const ok = await onReviseWithAi(reviseModal, revisePrompt.trim(), {
      syncStoryboard: reviseModal === "brief" ? reviseSyncSb : false,
      targetDurationSec: parsedDur,
      writeMode: reviseWriteMode,
    });
    if (ok) {
      setReviseModal(null);
      setRevisePrompt("");
      setReviseTargetDur("");
      setReviseWriteMode("replace");
    }
  };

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
    const durNum = Number(sbDuration.trim().replace(",", "."));
    if (!Number.isFinite(durNum) || durNum < 0.5 || durNum > 86_400) {
      onError("Durasi scene harus antara 0.5 sampai 86.400 detik (24 jam).");
      return;
    }
    const ok = await onAddScene({
      title: sbTitle.trim(),
      durationSec: durNum,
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
            <div
              role="group"
              aria-label="Mode tampilan storyboard"
              className="inline-flex items-center rounded-full border border-[#EAE6E0] bg-[#F7F5F2] p-0.5"
            >
              <button
                type="button"
                aria-pressed={viewMode === "cards"}
                onClick={() => setViewMode("cards")}
                className={`inline-flex items-center gap-1 rounded-full px-3 py-1.5 text-[11px] font-semibold cursor-pointer ${
                  viewMode === "cards"
                    ? "bg-[#141414] text-white"
                    : "text-[#5C5752] hover:text-[#141414]"
                }`}
              >
                <LayoutGrid className="h-3.5 w-3.5" />
                <span>Kartu Visual</span>
              </button>
              <button
                type="button"
                aria-pressed={viewMode === "shotlist"}
                onClick={() => setViewMode("shotlist")}
                className={`inline-flex items-center gap-1 rounded-full px-3 py-1.5 text-[11px] font-semibold cursor-pointer ${
                  viewMode === "shotlist"
                    ? "bg-[#141414] text-white"
                    : "text-[#5C5752] hover:text-[#141414]"
                }`}
              >
                <Table2 className="h-3.5 w-3.5" />
                <span>Tabel Shotlist</span>
              </button>
            </div>
            {!isLocked ? (
              <>
                {onReviseWithAi ? (
                  <>
                    <button
                      type="button"
                      disabled={Boolean(revisingMode)}
                      onClick={() => {
                        setReviseModal("storyboard");
                        setRevisePrompt("");
                        setReviseTargetDur("");
                        setReviseWriteMode("replace");
                      }}
                      className="inline-flex items-center gap-1.5 rounded-full border border-[#BE2930]/35 bg-[#FCECEC] px-3.5 py-2 text-[11px] font-semibold text-[#8E1E24] transition-colors hover:bg-[#BE2930] hover:text-white disabled:opacity-50 cursor-pointer"
                    >
                      {revisingMode === "storyboard" ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Wand2 className="h-3.5 w-3.5" />
                      )}
                      <span>Revisi Storyboard</span>
                    </button>
                    <button
                      type="button"
                      disabled={Boolean(revisingMode)}
                      onClick={() => {
                        setReviseModal("brief");
                        setRevisePrompt("");
                        setReviseSyncSb(true);
                      }}
                      className="inline-flex items-center gap-1.5 rounded-full border border-[#EAE6E0] bg-white px-3.5 py-2 text-[11px] font-semibold text-[#141414] transition-colors hover:border-[#BE2930] hover:text-[#BE2930] disabled:opacity-50 cursor-pointer"
                    >
                      {revisingMode === "brief" ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Sparkles className="h-3.5 w-3.5 text-[#BE2930]" />
                      )}
                      <span>Revisi Brief</span>
                    </button>
                  </>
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
                            ? {
                                title: sbTitle.trim() || undefined,
                                note: sbVisual.trim() || undefined,
                                durationSec: Number(sbDuration) || 4,
                                visual: sbVisual.trim(),
                                onScreenText: sbOnScreen.trim(),
                                voiceover: sbVoiceover.trim(),
                              }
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
                  step={0.5}
                  aria-label="Durasi scene dalam detik"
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

      {viewMode === "shotlist" ? (
        <ShotlistTableView
          scenes={storyboard}
          busy={busy}
          downloadingPdf={downloadingPdf}
          revisingMode={revisingMode}
          isLocked={isLocked}
          canManage={canManage}
          onPatchScene={onPatchScene}
          onAddQuickShot={(payload) => onAddScene(payload)}
          onDeleteScene={(id) => setConfirmDeleteId(id)}
          onOpenAiShotlist={
            onReviseWithAi
              ? () => {
                  setReviseModal("shotlist");
                  setRevisePrompt("");
                  setReviseTargetDur("");
                  setReviseWriteMode("replace");
                }
              : undefined
          }
          onDownloadPdf={async () => {
            if (onDownloadShotlistPdf) await onDownloadShotlistPdf();
          }}
          onError={onError}
        />
      ) : storyboard.length === 0 ? (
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
            const editable = !isLocked && canManage(scene.createdById);
            const isPdfScene = scene.kind === "pdf" || isPdfItemUrl(safeFrame);
            if (isPdfScene && safeFrame) {
              return (
                <article key={scene.id} className="card-warm overflow-hidden">
                  <PdfFrameViewer
                    src={safeFrame}
                    title={scene.title}
                    badge={`S${String(scene.order).padStart(2, "0")}`}
                    heightClass="h-[70vh] min-h-[420px] sm:min-h-[720px] max-h-[1040px]"
                    actions={
                      editable ? (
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
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => setConfirmDeleteId(scene.id)}
                            aria-label="Hapus PDF storyboard"
                            className="inline-flex h-7 w-7 items-center justify-center rounded-full text-[#5C5752] hover:bg-[#FCECEC] hover:text-[#8E1E24] disabled:opacity-40 cursor-pointer"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </>
                      ) : null
                    }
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
                className="overflow-hidden rounded-2xl border border-[#141414]/25 bg-white shadow-xs"
              >
                <div className="grid grid-cols-1 md:grid-cols-[340px_minmax(0,1fr)] lg:grid-cols-[380px_minmax(0,1fr)]">
                  {/* Left Cell: Large Sketch Frame (PDF Storyboard 2-column table) */}
                  <div className="flex flex-col justify-between border-b border-[#141414]/20 bg-[#FCFBF9] p-3.5 md:border-b-0 md:border-r">
                    <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                      <span className="min-w-0 rounded bg-[#141414] px-2 py-0.5 font-mono text-[10.5px] font-bold text-white">
                        Sc {scene.sceneNumber ?? scene.order} · Sh {scene.shotNumber ?? 1} · {formatSingleDuration(scene.durationSec)}
                      </span>
                      <span className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold ${sceneStatusStyle(scene.status)}`}>
                        {scene.status === "siap" ? <Check className="h-3 w-3" /> : null}
                        <span>{sceneStatusLabel(scene.status)}</span>
                      </span>
                    </div>
                    <div className="relative flex aspect-[9/12] w-full items-center justify-center overflow-hidden rounded-xl border border-[#EAE6E0] bg-white">
                      {generatingIds[scene.id] ? (
                        <div className="flex h-full w-full flex-col items-center justify-center gap-2.5 bg-[#FCFBF9] p-4 text-center">
                          <div className="ai-working-shimmer flex h-11 w-11 items-center justify-center rounded-2xl border border-[#BE2930]/25 bg-[#FCECEC] text-[#BE2930]">
                            <Loader2 className="h-5 w-5 animate-spin" />
                          </div>
                          <div>
                            <p className="text-xs font-bold text-[#141414]">Membuat visual...</p>
                            <p className="mt-0.5 font-mono text-[10px] text-[#5C5752]">
                              {generatingIds[scene.id] === "auto" ? "Kombo rotasi AI" : generatingIds[scene.id]}
                            </p>
                          </div>
                        </div>
                      ) : safeFrame ? (
                        <img
                          src={safeFrame}
                          alt={scene.title}
                          className="h-full w-full object-contain bg-white"
                          loading={idx < 6 ? "eager" : "lazy"}
                        />
                      ) : (
                        <div className="flex h-full flex-col items-center justify-center gap-2 p-4 text-center text-xs text-[#5C5752]">
                          <ImagePlus className="h-6 w-6 text-[#F6BA42]" />
                          <span>Belum ada frame · Ctrl+V atau generate AI</span>
                          {editable && onGenerateVisual ? (
                            <button
                              type="button"
                              onClick={() => openVisualModal(scene)}
                              className="mt-1 inline-flex items-center gap-1.5 rounded-full bg-[#BE2930] px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-[#8E1E24] cursor-pointer"
                            >
                              <Sparkles className="h-3.5 w-3.5" />
                              <span>Bikin Visual</span>
                            </button>
                          ) : null}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Right Cell: Scene Details (Segmen, Durasi, Adegan, Teks Layar, VO) */}
                  <div className="flex min-w-0 flex-col justify-between gap-4 p-4 sm:p-5">
                    <div className="space-y-3">
                      <div className="border-b border-[#EAE6E0] pb-2.5">
                        <p className="font-mono text-[10px] font-bold uppercase tracking-[0.06em] text-[#5C5752]">
                          Segmen &amp; Adegan
                        </p>
                        <h3 className="mt-0.5 break-words text-base font-bold text-[#141414]">{scene.title}</h3>
                      </div>

                      <div>
                        <p className="text-[11px] font-bold uppercase tracking-[0.04em] text-[#5C5752]">
                          Visual / Adegan
                        </p>
                        <p className="mt-1 whitespace-pre-line break-words text-[13px] leading-relaxed text-[#141414]">
                          {scene.visual}
                        </p>
                      </div>

                      {(scene.onScreenText || scene.voiceover) ? (
                        <div className="grid grid-cols-1 gap-2.5 pt-1 sm:grid-cols-2">
                          {scene.onScreenText ? (
                            <div className="rounded-xl border border-[#EAE6E0] bg-[#FCFBF9] px-3 py-2 text-xs">
                              <span className="block font-mono text-[10px] font-bold uppercase text-[#5C5752]">
                                Teks Layar
                              </span>
                              <span className="mt-0.5 block break-words text-[#141414]">{scene.onScreenText}</span>
                            </div>
                          ) : null}
                          {scene.voiceover ? (
                            <div className="rounded-xl border border-[#EAE6E0] bg-[#FCFBF9] px-3 py-2 text-xs">
                              <span className="block font-mono text-[10px] font-bold uppercase text-[#5C5752]">
                                Voiceover (VO)
                              </span>
                              <span className="mt-0.5 block break-words text-[#141414]">{scene.voiceover}</span>
                            </div>
                          ) : null}
                        </div>
                      ) : null}
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#EAE6E0] pt-2.5">
                      <div className="flex items-center gap-1.5">
                        <ProfileAvatar name={scene.createdBy} src={scene.createdByAvatar} size="xs" />
                        <span className="text-[10px] font-medium text-[#5C5752]">{scene.createdBy}</span>
                      </div>
                      {editable ? (
                        <div className="flex flex-wrap items-center gap-1.5">
                          {onGenerateVisual ? (
                            <button
                              type="button"
                              disabled={Boolean(generatingIds[scene.id])}
                              onClick={() => openVisualModal(scene)}
                              className="inline-flex items-center gap-1 rounded-full bg-[#BE2930] px-2.5 py-1 text-[10px] font-semibold text-white hover:bg-[#8E1E24] disabled:opacity-50 cursor-pointer"
                            >
                              {generatingIds[scene.id] ? (
                                <Loader2 className="h-3 w-3 animate-spin" />
                              ) : (
                                <Sparkles className="h-3 w-3" />
                              )}
                              <span>{safeFrame ? "Generate Ulang" : "Bikin Visual"}</span>
                            </button>
                          ) : null}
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
                              aria-pressed={scene.status === st}
                              onClick={() => void onPatchScene(scene.id, { status: st })}
                              className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold disabled:cursor-not-allowed ${
                                scene.status === st
                                  ? "border-[#141414] bg-[#141414] text-white"
                                  : "cursor-pointer border-[#EAE6E0] bg-white text-[#5C5752] hover:text-[#141414]"
                              }`}
                            >
                              {sceneStatusLabel(st)}
                            </button>
                          ))}
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => setConfirmDeleteId(scene.id)}
                            aria-label="Hapus scene"
                            className="inline-flex h-7 w-7 items-center justify-center rounded-full text-[#5C5752] hover:bg-[#FCECEC] hover:text-[#8E1E24] disabled:opacity-40 cursor-pointer"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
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
      <ConfirmDeleteModal
        open={Boolean(confirmDeleteId)}
        title="Hapus Item Storyboard?"
        description="Item atau dokumen PDF storyboard yang dihapus tidak bisa dikembalikan."
        busy={busy}
        onCancel={() => setConfirmDeleteId(null)}
        onConfirm={async () => {
          if (!confirmDeleteId) return;
          await onDeleteScene(confirmDeleteId);
          setConfirmDeleteId(null);
        }}
      />

      {visualModalScene && typeof document !== "undefined"
        ? createPortal(
            <div
              className="ai-backdrop-in fixed inset-0 z-50 flex items-center justify-center bg-[#141414]/45 p-4"
              role="dialog"
              aria-modal="true"
              aria-labelledby="sb-visual-modal-title"
              onClick={() => {
                if (!generatingIds[visualModalScene.id]) setVisualModalScene(null);
              }}
            >
              <form
                onSubmit={(e) => void handleGenerateSubmit(e)}
                onClick={(e) => e.stopPropagation()}
                className="ai-modal-in max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-[24px] border border-[#EAE6E0] bg-white p-5 shadow-xl"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 id="sb-visual-modal-title" className="text-sm font-bold text-[#141414]">
                      Bikin Visual Frame — Sc {visualModalScene.sceneNumber ?? visualModalScene.order} · Sh {visualModalScene.shotNumber ?? 1}
                    </h3>
                    <p className="mt-0.5 text-[11px] text-[#5C5752]">
                      Terhubung ke aistudio2api. Jika model limit, otomatis rotasi ke model gambar lain.
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={Boolean(generatingIds[visualModalScene.id])}
                    onClick={() => setVisualModalScene(null)}
                    aria-label="Tutup modal"
                    className="rounded-lg p-1 text-[#5C5752] hover:bg-[#F7F5F2] disabled:opacity-50 cursor-pointer"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>

                <div className="mt-4 space-y-3">
                  <label className="block">
                    <span className="mb-1 block text-xs font-semibold text-[#141414]">Prompt Visual</span>
                    <textarea
                      rows={4}
                      required
                      value={visualPrompt}
                      onChange={(e) => setVisualPrompt(e.target.value)}
                      placeholder="Jelaskan komposisi, objek, suasana, pencahayaan..."
                      className="w-full rounded-xl border border-[#EAE6E0] bg-[#F7F5F2] p-3 text-xs leading-relaxed text-[#141414] focus:border-[#BE2930] focus:bg-white focus:outline-none"
                    />
                  </label>

                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                    <div className="block sm:col-span-1">
                      <span className="mb-1 block text-[11px] font-semibold text-[#141414]">Model (Auto Rotasi)</span>
                      <CustomDropdown
                        ariaLabel="Model gambar AI"
                        value={visualModel}
                        options={IMAGE_MODEL_OPTIONS.map((m) => ({ value: m.id, label: m.label }))}
                        onChange={setVisualModel}
                        portal
                        size="sm"
                        minMenuWidth={180}
                        triggerClassName="rounded-xl border-[#EAE6E0] px-2.5 py-2"
                      />
                    </div>

                    <div className="block">
                      <span className="mb-1 block text-[11px] font-semibold text-[#141414]">Gaya</span>
                      <CustomDropdown
                        ariaLabel="Gaya visual frame"
                        value={visualStyle}
                        options={IMAGE_STYLE_OPTIONS.map((st) => ({
                          value: st.id as "free" | "storyboard" | "editorial" | "flat",
                          label: st.label,
                        }))}
                        onChange={setVisualStyle}
                        portal
                        size="sm"
                        minMenuWidth={160}
                        triggerClassName="rounded-xl border-[#EAE6E0] px-2.5 py-2"
                      />
                    </div>

                    <div className="block">
                      <span className="mb-1 block text-[11px] font-semibold text-[#141414]">Rasio</span>
                      <CustomDropdown
                        ariaLabel="Rasio aspek frame"
                        value={visualAspect}
                        options={[
                          { value: "4:5", label: "4:5 (Feed)" },
                          { value: "9:16", label: "9:16 (Reels)" },
                          { value: "1:1", label: "1:1 (Persegi)" },
                          { value: "16:9", label: "16:9 (Lanskap)" },
                        ]}
                        onChange={setVisualAspect}
                        portal
                        size="sm"
                        minMenuWidth={140}
                        triggerClassName="rounded-xl border-[#EAE6E0] px-2.5 py-2"
                      />
                    </div>
                  </div>
                </div>

                <div className="mt-5 flex items-center justify-end gap-2">
                  <button
                    type="button"
                    disabled={Boolean(generatingIds[visualModalScene.id])}
                    onClick={() => setVisualModalScene(null)}
                    className="rounded-full border border-[#EAE6E0] px-4 py-2 text-xs font-semibold text-[#141414] disabled:opacity-50 cursor-pointer"
                  >
                    Batal
                  </button>
                  <button
                    type="submit"
                    disabled={Boolean(generatingIds[visualModalScene.id])}
                    className="inline-flex items-center gap-1.5 rounded-full bg-[#BE2930] px-4 py-2 text-xs font-semibold text-white hover:bg-[#8E1E24] disabled:opacity-60 cursor-pointer"
                  >
                    {generatingIds[visualModalScene.id] ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Sparkles className="h-3.5 w-3.5" />
                    )}
                    <span>{generatingIds[visualModalScene.id] ? "Memproses..." : "Generate Frame"}</span>
                  </button>
                </div>
              </form>
            </div>,
            document.body,
          )
        : null}

      {reviseModal && typeof document !== "undefined"
        ? createPortal(
            <div
              className="ai-backdrop-in fixed inset-0 z-50 flex items-center justify-center bg-[#141414]/45 p-4"
              role="dialog"
              aria-modal="true"
              aria-labelledby="sb-revise-modal-title"
              onClick={() => !revisingMode && setReviseModal(null)}
            >
          <form
            onSubmit={(e) => void handleReviseSubmit(e)}
            onClick={(e) => e.stopPropagation()}
            className="ai-modal-in max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-[24px] border border-[#EAE6E0] bg-white p-5 shadow-xl"
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 id="sb-revise-modal-title" className="text-sm font-bold text-[#141414]">
                  {reviseModal === "storyboard"
                    ? "Revisi Storyboard dengan AI"
                    : reviseModal === "shotlist"
                      ? "Generate Shotlist AI (Scene → Shot)"
                      : "Revisi Brief dengan AI"}
                </h3>
                <p className="mt-0.5 text-[11px] text-[#5C5752]">
                  {reviseModal === "storyboard"
                    ? "Masukkan arahan revisi untuk memperbarui urutan, durasi, deskripsi visual, teks layar, dan VO."
                    : reviseModal === "shotlist"
                      ? "Pecah produksi ke hierarki Scene → Shot lengkap (shot size, movement, gear, lokasi, audio). Tanpa batas durasi."
                      : "Masukkan arahan revisi untuk memperbarui isi brief langsung dari halaman Storyboard."}
                </p>
              </div>
              <button
                type="button"
                disabled={Boolean(revisingMode)}
                onClick={() => setReviseModal(null)}
                aria-label="Tutup modal"
                className="rounded-lg p-1 text-[#5C5752] hover:bg-[#F7F5F2] cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 space-y-3">
              <textarea
                rows={4}
                required
                autoFocus
                aria-label="Instruksi revisi AI"
                value={revisePrompt}
                onChange={(e) => setRevisePrompt(e.target.value)}
                placeholder={
                  reviseModal === "storyboard"
                    ? "Contoh: Buat transisi lebih sinematik, pertegas lighting golden hour di tiap scene, dan ringkas teks layar."
                    : reviseModal === "shotlist"
                      ? "Contoh: Dokumenter 3 menit tentang layanan MPP Siola, pecah detail tiap scene dengan shot B-roll, wawancara, dan transisi."
                      : "Contoh: Ubah nada lebih hangat khas Arek Suroboyo, tambahkan CTA komentar & simpan."
                }
                className="w-full rounded-xl border border-[#EAE6E0] bg-[#F7F5F2] p-3 text-xs leading-relaxed text-[#141414] focus:border-[#BE2930] focus:bg-white focus:outline-none"
              />

              {reviseModal === "storyboard" || reviseModal === "shotlist" ? (
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  <label className="block">
                    <span className="mb-1 block text-[11px] font-semibold text-[#141414]">
                      Target Durasi (detik, opsional)
                    </span>
                    <input
                      type="number"
                      min={1}
                      step={1}
                      value={reviseTargetDur}
                      onChange={(e) => setReviseTargetDur(e.target.value)}
                      placeholder="Kosongkan untuk bebas"
                      className="w-full rounded-xl border border-[#EAE6E0] bg-[#F7F5F2] px-3 py-2 text-xs text-[#141414] focus:border-[#BE2930] focus:bg-white focus:outline-none"
                    />
                  </label>
                  <div className="block">
                    <span className="mb-1 block text-[11px] font-semibold text-[#141414]">
                      Mode Penulisan
                    </span>
                    <CustomDropdown
                      ariaLabel="Mode penulisan storyboard atau shotlist"
                      value={reviseWriteMode}
                      options={[
                        { value: "replace", label: "Ganti seluruh baris" },
                        { value: "append", label: "Tambahkan di akhir (append)" },
                      ]}
                      onChange={setReviseWriteMode}
                      portal
                      size="sm"
                      minMenuWidth={200}
                      triggerClassName="rounded-xl border-[#EAE6E0] px-3 py-2 text-xs"
                    />
                  </div>
                </div>
              ) : null}

              {reviseModal === "brief" ? (
                <label className="flex cursor-pointer items-center gap-2 text-xs text-[#141414]">
                  <input
                    type="checkbox"
                    checked={reviseSyncSb}
                    onChange={(e) => setReviseSyncSb(e.target.checked)}
                    className="h-4 w-4 accent-[#BE2930]"
                  />
                  <span>Tarik &amp; perbarui scene Storyboard otomatis</span>
                </label>
              ) : null}
            </div>

            <div className="mt-5 flex items-center justify-end gap-2">
              <button
                type="button"
                disabled={Boolean(revisingMode)}
                onClick={() => setReviseModal(null)}
                className="rounded-full border border-[#EAE6E0] px-4 py-2 text-xs font-semibold text-[#141414] cursor-pointer"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={Boolean(revisingMode)}
                className="inline-flex items-center gap-1.5 rounded-full bg-[#BE2930] px-4 py-2 text-xs font-semibold text-white hover:bg-[#8E1E24] disabled:opacity-60 cursor-pointer"
              >
                {revisingMode ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Wand2 className="h-3.5 w-3.5" />
                )}
                <span>
                  {revisingMode
                    ? "Memproses..."
                    : reviseModal === "storyboard"
                      ? "Terapkan Revisi"
                      : reviseModal === "shotlist"
                        ? "Buat Shotlist"
                        : "Revisi Brief"}
                </span>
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
