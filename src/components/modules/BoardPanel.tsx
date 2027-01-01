"use client";

import { useRef, useState } from "react";
import { isPrivilegedUserRole } from "@/lib/roles";
import { MoodboardSection } from "./board/MoodboardSection";
import { StoryboardSection } from "./board/StoryboardSection";
import { formatDurationTotal, formatSingleDuration } from "./board/board-utils";
import type {
  MoodboardItem,
  PublicUserProfile,
  ReviewProject,
  StoryboardScene,
} from "@/types/studio";

const IMAGE_URL_RE = /\.(png|jpe?g|webp|gif)(\?.*)?$/i;

export function BoardPanel({
  mode,
  project,
  activeProfile,
  moodboard,
  storyboard,
  onMoodboardChange,
  onStoryboardChange,
  onProjectUpdated,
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
  onProjectUpdated?: (project: ReviewProject) => void;
  onFeedback: (msg: string) => void;
  onError: (msg: string) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [generatingMoodboard, setGeneratingMoodboard] = useState(false);
  const [downloadingMbPdf, setDownloadingMbPdf] = useState(false);
  const [downloadingShotlistPdf, setDownloadingShotlistPdf] = useState(false);
  const [generatingIds, setGeneratingIds] = useState<Record<string, string>>({});
  const [revisingMode, setRevisingMode] = useState<"storyboard" | "brief" | "shotlist" | null>(null);

  const currentProjectIdRef = useRef(project.id);
  currentProjectIdRef.current = project.id;
  const patchSeqRef = useRef(0);
  const patchQueueRef = useRef<Promise<void>>(Promise.resolve());

  const isPrivileged = isPrivilegedUserRole(activeProfile?.roles ?? activeProfile?.role);
  const isOwner = Boolean(project.picId && activeProfile?.id && project.picId === activeProfile.id);
  const isLocked = (project.status === "acc" && !isPrivileged) || (!isOwner && !isPrivileged);
  const canManage = (createdById?: string) =>
    !isLocked && (isPrivileged || isOwner || Boolean(createdById && activeProfile?.id && createdById === activeProfile.id));

  // Keep BoardPanel state aligned without firing cross-project updates
  const safePatchStoryboard = async (
    sceneId: string,
    patch: Parameters<typeof patchStoryboard>[1],
  ): Promise<boolean> => {
    if (revisingMode) {
      onError("Tunggu proses AI selesai sebelum mengubah shot.");
      return false;
    }
    return patchStoryboard(sceneId, patch);
  };

  const uploadBoardFile = async (
    file: File,
    opts?: {
      sceneId?: string;
      title?: string;
      note?: string;
      durationSec?: number;
      visual?: string;
      onScreenText?: string;
      voiceover?: string;
    },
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
        fd.append("durationSec", String(isPdf ? 1 : (opts?.durationSec ?? 4)));
        fd.append(
          "visual",
          opts?.visual?.trim() ||
            (isPdf
              ? "Dokumen storyboard lengkap dalam format PDF."
              : "Referensi visual dari gambar tempelan."),
        );
        fd.append("onScreenText", opts?.onScreenText?.trim() || "");
        fd.append("voiceover", opts?.voiceover?.trim() || "");
      }
      const targetProjId = project.id;
      const res = await fetch(`/api/reviews/${targetProjId}/board`, {
        method: "POST",
        body: fd,
      });
      const json = await res.json().catch(() => ({}));
      if (currentProjectIdRef.current !== targetProjId) return;
      if (!res.ok || !json.ok) {
        throw new Error(json.error || "Gagal mengunggah file ke papan proyek.");
      }
      if (Array.isArray(json.moodboard)) onMoodboardChange(json.moodboard);
      if (Array.isArray(json.storyboard)) onStoryboardChange(json.storyboard);
      onFeedback(
        isPdf
          ? `PDF ${mode === "moodboard" ? "moodboard" : "storyboard"} tersimpan.`
          : mode === "moodboard"
            ? "Gambar ditambahkan ke moodboard."
            : opts?.sceneId
              ? "Frame scene diperbarui."
              : "Scene baru ditambahkan dari gambar.",
      );
    } catch (e) {
      onError(e instanceof Error ? e.message : "Gagal mengunggah file.");
    } finally {
      setBusy(false);
    }
  };

  const addMoodboardJson = async (payload: {
    kind: MoodboardItem["kind"];
    title: string;
    url?: string;
    hex?: string;
    note?: string;
  }): Promise<boolean> => {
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
      onFeedback("Item moodboard tersimpan ke database.");
      return true;
    } catch (e) {
      onError(e instanceof Error ? e.message : "Gagal menambah item moodboard.");
      return false;
    } finally {
      setBusy(false);
    }
  };

  const addSceneJson = async (payload: {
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
  }): Promise<boolean> => {
    setBusy(true);
    onError("");
    try {
      const res = await fetch(`/api/reviews/${project.id}/board`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ board: "storyboard", ...payload, status: "draft" }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.ok) {
        throw new Error(json.error || "Gagal menambah scene storyboard.");
      }
      if (Array.isArray(json.storyboard)) onStoryboardChange(json.storyboard);
      onFeedback("Scene storyboard tersimpan ke database.");
      return true;
    } catch (e) {
      onError(e instanceof Error ? e.message : "Gagal menambah scene storyboard.");
      return false;
    } finally {
      setBusy(false);
    }
  };

  const patchStoryboard = async (
    sceneId: string,
    patch: Partial<{
      move: "up" | "down";
      nonPdfOnly: boolean;
      title: string;
      durationSec: number;
      visual: string;
      onScreenText: string;
      voiceover: string;
      frameUrl: string;
      sceneNumber: number;
      shotNumber: number;
      shotSize: string;
      movement: string;
      gear: string;
      location: string;
      extInt: "EXT" | "INT" | "";
      sound: boolean;
      preferred: boolean;
      status: StoryboardScene["status"];
    }>,
  ): Promise<boolean> => {
    const targetProjId = project.id;
    const seq = ++patchSeqRef.current;
    onError("");
    let ok = false;
    const run = async () => {
      setBusy(true);
      try {
        const res = await fetch(`/api/reviews/${targetProjId}/board`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ board: "storyboard", id: sceneId, ...patch }),
        });
        const json = await res.json().catch(() => ({}));
        if (!res.ok || !json.ok) throw new Error(json.error || "Gagal memperbarui scene.");
        if (currentProjectIdRef.current === targetProjId && seq >= patchSeqRef.current && Array.isArray(json.storyboard)) {
          onStoryboardChange(json.storyboard);
        }
        ok = true;
      } catch (e) {
        if (currentProjectIdRef.current === targetProjId) {
          onError(e instanceof Error ? e.message : "Gagal memperbarui scene.");
        }
      } finally {
        setBusy(false);
      }
    };
    const nextTask = patchQueueRef.current.then(run, run);
    patchQueueRef.current = nextTask;
    await nextTask;
    return ok;
  };

  const curateMoodboard = async (
    prompt?: string,
    targetCount?: number,
    replaceExisting?: boolean,
  ): Promise<boolean> => {
    const targetProjId = project.id;
    setGeneratingMoodboard(true);
    onError("");
    try {
      const res = await fetch(`/api/reviews/${targetProjId}/moodboard-ai`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          prompt: prompt?.trim() || undefined,
          targetCount,
          replaceExisting: Boolean(replaceExisting),
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (currentProjectIdRef.current !== targetProjId) return false;
      if (!res.ok || !json.ok) {
        throw new Error(json.error || "Gagal mengkurasi Moodboard AI.");
      }
      if (Array.isArray(json.moodboard)) onMoodboardChange(json.moodboard);
      const statsInfo =
        json.stats && typeof json.stats.selectedCount === "number"
          ? ` (${json.stats.selectedCount} foto dipilih dari ${json.stats.searchedCount ?? 0} referensi)`
          : "";
      onFeedback(`Kurasi Moodboard tersimpan ke web${statsInfo}.`);
      return true;
    } catch (e) {
      if (currentProjectIdRef.current === targetProjId) {
        onError(e instanceof Error ? e.message : "Gagal mengkurasi Moodboard AI.");
      }
      return false;
    } finally {
      setGeneratingMoodboard(false);
    }
  };

  const triggerPdfDownload = async (endpoint: string, fallbackFilename: string, label: string) => {
    const res = await fetch(endpoint, { method: "POST" });
    if (!res.ok) {
      const json = await res.json().catch(() => ({}));
      throw new Error(json.error || `Gagal mengunduh PDF ${label}.`);
    }
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    const dispo = res.headers.get("Content-Disposition") || "";
    const matchUtf8 = dispo.match(/filename\*=UTF-8''([^;]+)/i);
    const matchQuoted = dispo.match(/filename="([^"]+)"/i);
    const matchPlain = dispo.match(/filename=([^;\s]+)/i);
    let decodedUtf8 = "";
    if (matchUtf8?.[1]) {
      try {
        decodedUtf8 = decodeURIComponent(matchUtf8[1]);
      } catch {
        decodedUtf8 = matchUtf8[1];
      }
    }
    a.download =
      decodedUtf8 ||
      matchQuoted?.[1] ||
      matchPlain?.[1] ||
      fallbackFilename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  };

  const downloadMoodboardPdf = async () => {
    setDownloadingMbPdf(true);
    onError("");
    try {
      await triggerPdfDownload(
        `/api/reviews/${project.id}/moodboard-pdf`,
        `moodboard-${project.code.toLowerCase()}.pdf`,
        "moodboard",
      );
      onFeedback("PDF Moodboard berhasil diunduh.");
    } catch (e) {
      onError(e instanceof Error ? e.message : "Gagal mengunduh PDF moodboard.");
    } finally {
      setDownloadingMbPdf(false);
    }
  };

  const downloadShotlistPdf = async () => {
    setDownloadingShotlistPdf(true);
    onError("");
    try {
      await triggerPdfDownload(
        `/api/reviews/${project.id}/shotlist-pdf`,
        `shotlist-${project.code.toLowerCase()}.pdf`,
        "shotlist",
      );
      onFeedback("PDF Shotlist (A4 Landscape) berhasil diunduh.");
    } catch (e) {
      onError(e instanceof Error ? e.message : "Gagal mengunduh PDF shotlist.");
    } finally {
      setDownloadingShotlistPdf(false);
    }
  };

  const generateSceneVisual = async (payload: {
    sceneId: string;
    prompt: string;
    model: string;
    style: "free" | "storyboard" | "editorial" | "flat";
    aspect: "4:5" | "9:16" | "1:1" | "16:9";
  }): Promise<boolean> => {
    const targetProjId = project.id;
    setGeneratingIds((prev) => ({ ...prev, [payload.sceneId]: payload.model }));
    onError("");
    try {
      const res = await fetch(`/api/reviews/${targetProjId}/storyboard-ai`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "generate_frame",
          ...payload,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (currentProjectIdRef.current !== targetProjId) return false;
      if (!res.ok || !json.ok) {
        throw new Error(json.error || "Gagal membuat visual scene.");
      }
      if (Array.isArray(json.storyboard)) onStoryboardChange(json.storyboard);
      const rotated =
        Array.isArray(json.rotatedFrom) && json.rotatedFrom.length > 0
          ? ` (rotasi otomatis dari ${json.rotatedFrom.join(", ")})`
          : "";
      onFeedback(`Visual frame dibuat dengan ${json.model}${rotated}.`);
      return true;
    } catch (e) {
      onError(e instanceof Error ? e.message : "Gagal membuat visual scene.");
      return false;
    } finally {
      setGeneratingIds((prev) => {
        const next = { ...prev };
        delete next[payload.sceneId];
        return next;
      });
    }
  };

  const reviseWithAi = async (
    target: "storyboard" | "brief" | "shotlist",
    prompt: string,
    opts?: { syncStoryboard?: boolean; targetDurationSec?: number | null; writeMode?: "replace" | "append" },
  ): Promise<boolean> => {
    const targetProjId = project.id;
    setRevisingMode(target);
    onError("");
    try {
      const body =
        target === "storyboard"
          ? {
              mode: "revise_storyboard",
              prompt,
              targetDurationSec: opts?.targetDurationSec ?? null,
              writeMode: opts?.writeMode ?? "replace",
            }
          : target === "shotlist"
            ? {
                mode: "generate_shotlist",
                prompt,
                targetDurationSec: opts?.targetDurationSec ?? null,
                writeMode: opts?.writeMode ?? "replace",
              }
            : {
                mode: "revise_brief",
                prompt,
                syncStoryboard: Boolean(opts?.syncStoryboard),
              };
      const res = await fetch(`/api/reviews/${targetProjId}/storyboard-ai`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const json = await res.json().catch(() => ({}));
      if (currentProjectIdRef.current !== targetProjId) return false;
      if (!res.ok || !json.ok) {
        throw new Error(json.error || `Gagal merevisi ${target}.`);
      }
      if (Array.isArray(json.storyboard)) onStoryboardChange(json.storyboard);
      if (json.project && onProjectUpdated) onProjectUpdated(json.project);
      onFeedback(
        target === "storyboard"
          ? `Storyboard direvisi oleh ${json.model || "AI"} (${json.countWritten ?? ""} baris).`
          : target === "shotlist"
            ? `Shotlist dibuat oleh ${json.model || "AI"} (${json.countWritten ?? ""} shot · ${formatSingleDuration(Number(json.totalDurationSec ?? 0))}).`
            : `Brief direvisi oleh ${json.model || "AI"}${opts?.syncStoryboard ? " & disinkronkan ke Storyboard" : ""}.`,
      );
      return true;
    } catch (e) {
      onError(e instanceof Error ? e.message : `Gagal merevisi ${target}.`);
      return false;
    } finally {
      setRevisingMode(null);
    }
  };

  const handleDelete = async (targetBoard: "moodboard" | "storyboard", itemId: string) => {
    const targetProjId = project.id;
    setBusy(true);
    onError("");
    try {
      const res = await fetch(
        `/api/reviews/${targetProjId}/board?board=${targetBoard}&itemId=${encodeURIComponent(itemId)}`,
        { method: "DELETE" },
      );
      const json = await res.json().catch(() => ({}));
      if (currentProjectIdRef.current !== targetProjId) return;
      if (!res.ok || !json.ok) throw new Error(json.error || "Gagal menghapus item.");
      if (targetBoard === "moodboard" && Array.isArray(json.moodboard)) {
        onMoodboardChange(json.moodboard);
      } else if (targetBoard === "storyboard" && Array.isArray(json.storyboard)) {
        onStoryboardChange(json.storyboard);
      }
      onFeedback("Item berhasil dihapus.");
    } catch (e) {
      if (currentProjectIdRef.current === targetProjId) {
        onError(e instanceof Error ? e.message : "Gagal menghapus item.");
      }
    } finally {
      setBusy(false);
    }
  };

  const handlePaste = async (e: React.ClipboardEvent) => {
    if (isLocked || busy) return;
    const target = e.target as HTMLElement | null;
    if (
      target?.closest('[role="dialog"]') ||
      (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable))
    ) {
      return;
    }
    const items = Array.from(e.clipboardData?.items || []);
    const imgItem = items.find((it) => it.type.startsWith("image/"));
    if (imgItem) {
      const file = imgItem.getAsFile();
      if (file) {
        e.preventDefault();
        await uploadBoardFile(file);
        return;
      }
    }
    const text = e.clipboardData?.getData("text/plain")?.trim();
    if (text && /^https?:\/\//i.test(text) && IMAGE_URL_RE.test(text)) {
      if (mode === "moodboard") {
        e.preventDefault();
        await addMoodboardJson({ kind: "image", title: "Referensi Tempelan", url: text });
      }
    }
  };

  const sceneRows = storyboard.filter((s) => s.kind !== "pdf");
  const waSummary = [
    `*${project.title}* (${project.formatLabel})`,
    `Moodboard: ${moodboard.length} item`,
    ...moodboard.slice(0, 6).map((m, i) => `- ${i + 1}. [${m.kind.toUpperCase()}] ${m.title}${m.hex ? ` (${m.hex})` : ""}${m.url ? ` ${m.url}` : ""}`),
    ...(moodboard.length > 6 ? [`... (+${moodboard.length - 6} item lainnya)`] : []),
    "",
    `Shotlist/Storyboard: ${sceneRows.length} shot (${formatDurationTotal(sceneRows)})`,
    ...sceneRows.slice(0, 8).map((s) => `- Sc ${s.sceneNumber ?? s.order} Sh ${s.shotNumber ?? 1} (${formatSingleDuration(s.durationSec)}): ${s.title} — ${s.visual}`),
    ...(sceneRows.length > 8 ? [`... (+${sceneRows.length - 8} shot lainnya)`] : []),
  ].join("\n");

  void activeProfile;

  if (mode === "moodboard") {
    return (
      <MoodboardSection
        moodboard={moodboard}
        waSummary={waSummary}
        busy={busy}
        generatingPdf={generatingMoodboard}
        downloadingPdf={downloadingMbPdf}
        isLocked={isLocked}
        canManage={canManage}
        onUploadFile={uploadBoardFile}
        onAddItem={addMoodboardJson}
        onCurateMoodboard={curateMoodboard}
        onDownloadMoodboardPdf={downloadMoodboardPdf}
        onDeleteItem={(id) => handleDelete("moodboard", id)}
        onPaste={(e) => void handlePaste(e)}
        onError={onError}
      />
    );
  }

  return (
    <StoryboardSection
      storyboard={storyboard}
      projectFormat={project.format}
      waSummary={waSummary}
      busy={busy}
      downloadingPdf={downloadingShotlistPdf}
      generatingIds={generatingIds}
      revisingMode={revisingMode}
      isLocked={isLocked}
      canManage={canManage}
      onUploadFile={uploadBoardFile}
      onAddScene={addSceneJson}
      onPatchScene={safePatchStoryboard}
      onDeleteScene={(id) => handleDelete("storyboard", id)}
      onGenerateVisual={generateSceneVisual}
      onReviseWithAi={reviseWithAi}
      onDownloadShotlistPdf={downloadShotlistPdf}
      onPaste={(e) => void handlePaste(e)}
      onError={onError}
    />
  );
}
