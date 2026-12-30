"use client";

import { useState } from "react";
import { MoodboardSection } from "./board/MoodboardSection";
import { StoryboardSection } from "./board/StoryboardSection";
import { formatDurationTotal } from "./board/board-utils";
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
  const [generatingIds, setGeneratingIds] = useState<Record<string, string>>({});
  const [revisingMode, setRevisingMode] = useState<"storyboard" | "brief" | null>(null);

  const isLocked = false;
  const canManage = (_createdById?: string) => true;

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
        fd.append("durationSec", String(isPdf ? 1 : opts?.durationSec || 4));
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
      const res = await fetch(`/api/reviews/${project.id}/board`, {
        method: "POST",
        body: fd,
      });
      const json = await res.json().catch(() => ({}));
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

  const generateMoodboardPdf = async (prompt?: string): Promise<boolean> => {
    setGeneratingMoodboard(true);
    onError("");
    try {
      const res = await fetch(`/api/reviews/${project.id}/moodboard-ai`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ prompt: prompt?.trim() || undefined }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.ok) {
        throw new Error(json.error || "Gagal membuat Moodboard PDF.");
      }
      if (Array.isArray(json.moodboard)) onMoodboardChange(json.moodboard);
      const statsInfo =
        json.stats && typeof json.stats.searchedCount === "number"
          ? ` (${json.stats.downloadedCount ?? 5} foto diunduh dari ${json.stats.searchedCount} pin Pinterest)`
          : "";
      onFeedback(`Papan Moodboard PDF terkurasi AI tersimpan${statsInfo}.`);
      return true;
    } catch (e) {
      onError(e instanceof Error ? e.message : "Gagal membuat Moodboard PDF.");
      return false;
    } finally {
      setGeneratingMoodboard(false);
    }
  };

  const generateSceneVisual = async (payload: {
    sceneId: string;
    prompt: string;
    model: string;
    style: "free" | "storyboard" | "editorial" | "flat";
    aspect: "4:5" | "9:16" | "1:1" | "16:9";
  }): Promise<boolean> => {
    setGeneratingIds((prev) => ({ ...prev, [payload.sceneId]: payload.model }));
    onError("");
    try {
      const res = await fetch(`/api/reviews/${project.id}/storyboard-ai`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "generate_frame",
          ...payload,
        }),
      });
      const json = await res.json().catch(() => ({}));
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
    target: "storyboard" | "brief",
    prompt: string,
    syncStoryboard = false,
  ): Promise<boolean> => {
    setRevisingMode(target);
    onError("");
    try {
      const res = await fetch(`/api/reviews/${project.id}/storyboard-ai`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          target === "storyboard"
            ? { mode: "revise_storyboard", prompt }
            : { mode: "revise_brief", prompt, syncStoryboard },
        ),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.ok) {
        throw new Error(json.error || `Gagal merevisi ${target}.`);
      }
      if (Array.isArray(json.storyboard)) onStoryboardChange(json.storyboard);
      if (json.project && onProjectUpdated) onProjectUpdated(json.project);
      onFeedback(
        target === "storyboard"
          ? `Storyboard direvisi oleh ${json.model || "AI"}.`
          : `Brief direvisi oleh ${json.model || "AI"}${syncStoryboard ? " & disinkronkan ke Storyboard" : ""}.`,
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
      onFeedback("Item berhasil dihapus.");
    } catch (e) {
      onError(e instanceof Error ? e.message : "Gagal menghapus item.");
    } finally {
      setBusy(false);
    }
  };

  const handlePaste = async (e: React.ClipboardEvent) => {
    if (isLocked) return;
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
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA")) return;
      if (mode === "moodboard") {
        e.preventDefault();
        await addMoodboardJson({ kind: "image", title: "Referensi Tempelan", url: text });
      }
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

  void activeProfile;

  if (mode === "moodboard") {
    return (
      <MoodboardSection
        moodboard={moodboard}
        waSummary={waSummary}
        busy={busy}
        generatingPdf={generatingMoodboard}
        isLocked={isLocked}
        canManage={canManage}
        onUploadFile={uploadBoardFile}
        onAddItem={addMoodboardJson}
        onGenerateMoodboardPdf={generateMoodboardPdf}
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
      generatingIds={generatingIds}
      revisingMode={revisingMode}
      isLocked={isLocked}
      canManage={canManage}
      onUploadFile={uploadBoardFile}
      onAddScene={addSceneJson}
      onPatchScene={patchStoryboard}
      onDeleteScene={(id) => handleDelete("storyboard", id)}
      onGenerateVisual={generateSceneVisual}
      onReviseWithAi={reviseWithAi}
      onPaste={(e) => void handlePaste(e)}
      onError={onError}
    />
  );
}
