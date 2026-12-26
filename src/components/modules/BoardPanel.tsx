"use client";

import { useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  Check,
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
import { isPrivilegedUserRole } from "@/lib/roles";
import type {
  MoodboardItem,
  PublicUserProfile,
  ReviewProject,
  StoryboardScene,
} from "@/types/studio";

const IMAGE_URL_RE = /\.(png|jpe?g|webp|gif)(\?.*)?$/i;

function isPrivileged(role?: string | string[]) {
  return isPrivilegedUserRole(role);
}

function formatDurationTotal(scenes: StoryboardScene[]): string {
  const total = scenes
    .filter((s) => s.kind !== "pdf")
    .reduce((acc, s) => acc + Math.max(0, Number(s.durationSec || 0)), 0);
  if (total < 60) return `${total.toFixed(total % 1 === 0 ? 0 : 1)} dtk`;
  const m = Math.floor(total / 60);
  const s = Math.round(total % 60);
  return `${m} mnt ${s} dtk`;
}

function pdfDownloadUrl(rawUrl: string, title: string): string {
  const slug =
    title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 48) || "dokumen";
  if (rawUrl.startsWith("/api/media/")) {
    const sep = rawUrl.includes("?") ? "&" : "?";
    return `${rawUrl}${sep}download=1&name=${encodeURIComponent(`${slug}.pdf`)}`;
  }
  return rawUrl;
}

function isPdfItemUrl(url?: string | null): boolean {
  return Boolean(url && /\.pdf([?#].*)?$/i.test(url));
}

function sceneStatusStyle(status: StoryboardScene["status"]): string {
  if (status === "siap") return "border-[#6DA06F]/50 bg-[#ECF4EC] text-[#141414]";
  if (status === "revisi") return "border-[#BE2930]/40 bg-[#FCECEC] text-[#8E1E24]";
  return "border-[#F6BA42]/60 bg-[#FEF6E4] text-[#8B420F]";
}

function sceneStatusLabel(status: StoryboardScene["status"]): string {
  if (status === "siap") return "Siap";
  if (status === "revisi") return "Revisi";
  return "Draf";
}

export function BoardPanel({
  mode,
  project,
  activeProfile,
  moodboard,
  storyboard,
  onMoodboardChange,
  onStoryboardChange,
  onFeedback,
  onError,
}: {
  mode: "moodboard" | "storyboard";
  project: ReviewProject;
  activeProfile: PublicUserProfile;
  moodboard: MoodboardItem[];
  storyboard: StoryboardScene[];
  onMoodboardChange: (items: MoodboardItem[]) => void;
  onStoryboardChange: (items: StoryboardScene[]) => void;
  onFeedback: (msg: string) => void;
  onError: (msg: string) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [composerOpen, setComposerOpen] = useState(() =>
    mode === "moodboard"
      ? (project.moodboard?.length ?? 0) === 0
      : (project.storyboard?.length ?? 0) === 0,
  );

  // Moodboard composer state
  const [mbKind, setMbKind] = useState<MoodboardItem["kind"]>("image");
  const [mbTitle, setMbTitle] = useState("");
  const [mbUrl, setMbUrl] = useState("");
  const [mbHex, setMbHex] = useState("#BE2930");
  const [mbNote, setMbNote] = useState("");

  // Storyboard composer state
  const [sbTitle, setSbTitle] = useState("");
  const [sbDuration, setSbDuration] = useState("4");
  const [sbVisual, setSbVisual] = useState("");
  const [sbOnScreen, setSbOnScreen] = useState("");
  const [sbVoiceover, setSbVoiceover] = useState("");
  const [sbFrameUrl, setSbFrameUrl] = useState("");

  const isLocked = false;
  const isProjectOwner = Boolean(project.picId && project.picId === activeProfile.id);

  const canManage = (_createdById?: string) => true;

  const uploadBoardFile = async (
    file: File,
    opts?: { sceneId?: string; title?: string; note?: string },
  ) => {
    if (isLocked) return;
    setBusy(true);
    onError("");
    try {
      const isPdf = file.type === "application/pdf" || /\.pdf$/i.test(file.name);
      const fd = new FormData();
      fd.append("board", mode);
      fd.append("file", file);
      if (opts?.sceneId) fd.append("sceneId", opts.sceneId);
      if (opts?.title) fd.append("title", opts.title);
      if (opts?.note) fd.append("note", opts.note);
      if (mode === "storyboard" && !opts?.sceneId) {
        fd.append("durationSec", String(isPdf ? 1 : Number(sbDuration) || 4));
        fd.append(
          "visual",
          sbVisual.trim() ||
            (isPdf
              ? "Dokumen storyboard lengkap dalam format PDF."
              : "Referensi visual dari gambar tempelan."),
        );
        fd.append("onScreenText", sbOnScreen.trim());
        fd.append("voiceover", sbVoiceover.trim());
      }
      const res = await fetch(`/api/reviews/${project.id}/board`, {
        method: "POST",
        body: fd,
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.ok) {
        throw new Error(json.error || "Gagal mengunggah file.");
      }
      if (mode === "moodboard" && Array.isArray(json.moodboard)) {
        onMoodboardChange(json.moodboard);
        setMbTitle("");
        setMbNote("");
        onFeedback(
          isPdf
            ? "PDF moodboard tersimpan dan siap dipratinjau."
            : "Gambar referensi tersimpan ke database moodboard.",
        );
      } else if (Array.isArray(json.storyboard)) {
        onStoryboardChange(json.storyboard);
        if (!opts?.sceneId) {
          setSbTitle("");
          setSbVisual("");
          setSbOnScreen("");
          setSbVoiceover("");
        }
        onFeedback(
          opts?.sceneId
            ? "Frame scene diperbarui di database."
            : isPdf
              ? "PDF storyboard tersimpan dan siap dipratinjau."
              : "Scene baru dari gambar tersimpan ke storyboard.",
        );
      }
    } catch (e) {
      onError(e instanceof Error ? e.message : "Gagal mengunggah file.");
    } finally {
      setBusy(false);
    }
  };

  const handlePaste = async (e: React.ClipboardEvent, sceneId?: string) => {
    if (isLocked) return;
    const items = Array.from(e.clipboardData?.items ?? []);
    const imgItem = items.find((it) => it.type.startsWith("image/"));
    if (imgItem) {
      const file = imgItem.getAsFile();
      if (file) {
        e.preventDefault();
        const ext = file.type.split("/")[1]?.replace("jpeg", "jpg") || "png";
        const named = new File(
          [file],
          file.name || `paste-${Date.now()}.${ext}`,
          { type: file.type || "image/png" },
        );
        await uploadBoardFile(named, {
          sceneId,
          title: mode === "moodboard" ? mbTitle.trim() || "Referensi Clipboard" : sbTitle.trim() || "Scene Tempelan",
          note: mbNote.trim() || undefined,
        });
        return;
      }
    }

    // Also allow pasting an internet image URL straight into the board container
    const targetTag = (e.target as HTMLElement)?.tagName;
    if (targetTag === "INPUT" || targetTag === "TEXTAREA") return;
    const text = (e.clipboardData?.getData("text/plain") || "").trim();
    const safeUrl = safeExternalUrl(text);
    if (safeUrl && IMAGE_URL_RE.test(safeUrl)) {
      e.preventDefault();
      if (mode === "moodboard") {
        await submitMoodboardJson({
          kind: "image",
          title: mbTitle.trim() || "Referensi dari Tautan",
          url: safeUrl,
          note: mbNote.trim() || undefined,
        });
      } else if (sceneId) {
        await patchStoryboard(sceneId, { frameUrl: safeUrl });
      } else {
        setSbFrameUrl(safeUrl);
        onFeedback("URL gambar frame terdeteksi. Lengkapi judul/visual lalu klik Tambah Scene.");
      }
    }
  };

  const submitMoodboardJson = async (payload: {
    kind: MoodboardItem["kind"];
    title: string;
    url?: string;
    hex?: string;
    note?: string;
  }) => {
    setBusy(true);
    onError("");
    try {
      const res = await fetch(`/api/reviews/${project.id}/board`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ board: "moodboard", ...payload }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.ok) {
        throw new Error(json.error || "Gagal menambah item moodboard.");
      }
      if (Array.isArray(json.moodboard)) onMoodboardChange(json.moodboard);
      setMbTitle("");
      setMbUrl("");
      setMbNote("");
      setComposerOpen(false);
      onFeedback("Item moodboard tersimpan ke database.");
    } catch (e) {
      onError(e instanceof Error ? e.message : "Gagal menambah item moodboard.");
    } finally {
      setBusy(false);
    }
  };

  const handleAddMoodboard = async (e: React.FormEvent) => {
    e.preventDefault();
    const title = mbTitle.trim();
    if (!title) {
      onError("Judul item wajib diisi.");
      return;
    }
    await submitMoodboardJson({
      kind: mbKind,
      title,
      url: mbKind === "image" || mbKind === "link" || mbKind === "pdf" ? mbUrl.trim() : undefined,
      hex: mbKind === "palette" ? mbHex.trim() : undefined,
      note: mbNote.trim() || undefined,
    });
  };

  const handleAddScene = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!sbTitle.trim() || !sbVisual.trim()) {
      onError("Judul scene dan deskripsi visual wajib diisi.");
      return;
    }
    setBusy(true);
    onError("");
    try {
      const res = await fetch(`/api/reviews/${project.id}/board`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          board: "storyboard",
          title: sbTitle.trim(),
          durationSec: Math.max(0.5, Math.min(300, Number(sbDuration) || 3)),
          visual: sbVisual.trim(),
          onScreenText: sbOnScreen.trim() || undefined,
          voiceover: sbVoiceover.trim() || undefined,
          frameUrl: sbFrameUrl.trim() || undefined,
          status: "draft",
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.ok) {
        throw new Error(json.error || "Gagal menambah scene storyboard.");
      }
      if (Array.isArray(json.storyboard)) onStoryboardChange(json.storyboard);
      setSbTitle("");
      setSbVisual("");
      setSbOnScreen("");
      setSbVoiceover("");
      setSbFrameUrl("");
      setComposerOpen(false);
      onFeedback("Scene storyboard tersimpan ke database.");
    } catch (e) {
      onError(e instanceof Error ? e.message : "Gagal menambah scene storyboard.");
    } finally {
      setBusy(false);
    }
  };

  const patchStoryboard = async (
    sceneId: string,
    patch: { move?: "up" | "down"; status?: StoryboardScene["status"]; frameUrl?: string },
  ) => {
    setBusy(true);
    onError("");
    try {
      const res = await fetch(`/api/reviews/${project.id}/board`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ board: "storyboard", id: sceneId, ...patch }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.ok) throw new Error(json.error || "Gagal memperbarui scene.");
      if (Array.isArray(json.storyboard)) onStoryboardChange(json.storyboard);
    } catch (e) {
      onError(e instanceof Error ? e.message : "Gagal memperbarui scene.");
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async (targetBoard: "moodboard" | "storyboard", itemId: string) => {
    setBusy(true);
    onError("");
    try {
      const res = await fetch(
        `/api/reviews/${project.id}/board?board=${targetBoard}&itemId=${encodeURIComponent(itemId)}`,
        { method: "DELETE" },
      );
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.ok) throw new Error(json.error || "Gagal menghapus item.");
      if (targetBoard === "moodboard" && Array.isArray(json.moodboard)) {
        onMoodboardChange(json.moodboard);
      } else if (targetBoard === "storyboard" && Array.isArray(json.storyboard)) {
        onStoryboardChange(json.storyboard);
      }
      setConfirmDeleteId(null);
      onFeedback("Item berhasil dihapus.");
    } catch (e) {
      onError(e instanceof Error ? e.message : "Gagal menghapus item.");
    } finally {
      setBusy(false);
    }
  };

  const waSummary = [
    `*${project.title}* (${project.formatLabel})`,
    `Moodboard: ${moodboard.length} item`,
    ...moodboard.slice(0, 6).map((m, i) => `- ${i + 1}. [${m.kind.toUpperCase()}] ${m.title}${m.hex ? ` (${m.hex})` : ""}${m.url ? ` ${m.url}` : ""}`),
    ...(moodboard.length > 6 ? [`... (+${moodboard.length - 6} item lainnya)`] : []),
    "",
    `Storyboard: ${storyboard.length} scene (${formatDurationTotal(storyboard)})`,
    ...storyboard.slice(0, 8).map((s) => `- Scene ${s.order} (${s.durationSec}d): ${s.title} — ${s.visual}`),
    ...(storyboard.length > 8 ? [`... (+${storyboard.length - 8} scene lainnya)`] : []),
  ].join("\n");

  if (mode === "moodboard") {
    return (
      <div className="mt-5 space-y-5" onPaste={(e) => void handlePaste(e)}>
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
                        if (f) void uploadBoardFile(f, { title: mbTitle.trim() || undefined, note: mbNote.trim() || undefined });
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
              {/* Paste / Drag-Drop zone */}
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
                  if (f) void uploadBoardFile(f, { title: mbTitle.trim() || undefined, note: mbNote.trim() || undefined });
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
                      if (f) void uploadBoardFile(f, { title: mbTitle.trim() || undefined, note: mbNote.trim() || undefined });
                      e.target.value = "";
                    }}
                  />
                </label>
              </div>

              {/* Manual item form */}
              <form onSubmit={handleAddMoodboard} className="space-y-3 rounded-2xl border border-[#EAE6E0] bg-white p-4">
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
                    placeholder="Judul referensi (mis. Komposisi tipografi poster)..."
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

        {/* Moodboard grid */}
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
                              onClick={() => void handleDelete("moodboard", item.id)}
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

  // Storyboard mode
  return (
    <div className="mt-5 space-y-5" onPaste={(e) => void handlePaste(e)}>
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
                      if (f) void uploadBoardFile(f, { title: sbTitle.trim() || undefined, note: sbVisual.trim() || undefined });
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
          <form
            onSubmit={handleAddScene}
            className="mt-4 space-y-2.5 border-t border-[#EAE6E0] pt-4"
          >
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
                            onClick={() => void patchStoryboard(scene.id, { move: "up" })}
                            aria-label="Naikkan urutan"
                            className="inline-flex h-7 w-7 items-center justify-center rounded-full border border-[#EAE6E0] bg-white text-[#141414] hover:bg-[#F7F5F2] disabled:opacity-40 cursor-pointer"
                          >
                            <ArrowUp className="h-3 w-3" />
                          </button>
                          <button
                            type="button"
                            disabled={busy || idx === storyboard.length - 1}
                            onClick={() => void patchStoryboard(scene.id, { move: "down" })}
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
                                onClick={() => void handleDelete("storyboard", scene.id)}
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
                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#EAE6E0] bg-[#FCFBF9] px-4 py-2.5">
                    <p className="text-[11px] text-[#5C5752]">{scene.visual}</p>
                    <div className="flex items-center gap-1.5">
                      <ProfileAvatar name={scene.createdBy} src={scene.createdByAvatar} size="xs" />
                      <span className="text-[10px] font-medium text-[#5C5752]">{scene.createdBy}</span>
                    </div>
                  </div>
                </article>
              );
            }
            return (
              <article
                key={scene.id}
                tabIndex={0}
                onPaste={(e) => {
                  if (editable) {
                    e.stopPropagation();
                    void handlePaste(e, scene.id);
                  }
                }}
                className="card-warm p-4 focus:border-[#BE2930]/50 focus:outline-none"
              >
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-[160px_minmax(0,1fr)]">
                  {/* Frame thumbnail */}
                  <div className="relative overflow-hidden rounded-xl border border-[#EAE6E0] bg-[#141414]/5 aspect-[16/10] sm:aspect-[4/3]">
                    {safeFrame ? (
                      <img
                        src={safeFrame}
                        alt={scene.title}
                        className="h-full w-full object-cover"
                        loading="lazy"
                      />
                    ) : (
                      <div className="flex h-full flex-col items-center justify-center p-2 text-center text-[10px] text-[#5C5752]">
                        <ClipboardPaste className="mb-1 h-4 w-4 text-[#8B847C]" />
                        <span>Klik kartu + Ctrl+V frame</span>
                      </div>
                    )}
                    <span className="absolute left-2 top-2 rounded-full bg-[#141414]/85 px-2 py-0.5 font-mono text-[10px] font-bold text-white">
                      S{String(scene.order).padStart(2, "0")} · {scene.durationSec}d
                    </span>
                  </div>

                  {/* Details */}
                  <div className="min-w-0 flex flex-col justify-between gap-2">
                    <div>
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <h3 className="text-sm font-bold text-[#141414]">{scene.title}</h3>
                        <span
                          className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[10px] font-semibold ${sceneStatusStyle(
                            scene.status,
                          )}`}
                        >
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
                                if (f) void uploadBoardFile(f, { sceneId: scene.id });
                                e.target.value = "";
                              }}
                            />
                          </label>
                          <button
                            type="button"
                            disabled={busy || idx === 0}
                            onClick={() => void patchStoryboard(scene.id, { move: "up" })}
                            aria-label="Naikkan urutan"
                            className="inline-flex h-7 w-7 items-center justify-center rounded-full border border-[#EAE6E0] bg-white text-[#141414] hover:bg-[#F7F5F2] disabled:opacity-40 cursor-pointer"
                          >
                            <ArrowUp className="h-3 w-3" />
                          </button>
                          <button
                            type="button"
                            disabled={busy || idx === storyboard.length - 1}
                            onClick={() => void patchStoryboard(scene.id, { move: "down" })}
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
                              onClick={() => void patchStoryboard(scene.id, { status: st })}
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
                                onClick={() => void handleDelete("storyboard", scene.id)}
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
