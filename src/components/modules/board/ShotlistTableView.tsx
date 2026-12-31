"use client";

import { useRef, useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  Download,
  Loader2,
  Mic,
  Plus,
  Star,
  Trash2,
  Wand2,
} from "lucide-react";
import { formatDurationHms } from "./board-utils";
import type { StoryboardScene } from "@/types/studio";

const SHOT_SIZE_OPTIONS = ["", "EWS", "WS", "MS", "MCU", "CU", "ECU", "OTS", "POV"];
const MOVEMENT_OPTIONS = ["", "Static", "Handheld", "Gimbal", "Push-In", "Pull-Out", "Pan", "Tilt", "Drone", "Tracking"];

export type ShotlistRowPatch = Partial<{
  move: "up" | "down";
  nonPdfOnly: boolean;
  title: string;
  durationSec: number;
  visual: string;
  onScreenText: string;
  voiceover: string;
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
}>;

export function ShotlistTableView({
  scenes,
  busy,
  downloadingPdf,
  revisingMode,
  isLocked,
  canManage,
  onPatchScene,
  onAddQuickShot,
  onDeleteScene,
  onOpenAiShotlist,
  onDownloadPdf,
  onError,
}: {
  scenes: StoryboardScene[];
  busy: boolean;
  downloadingPdf: boolean;
  revisingMode: "storyboard" | "brief" | "shotlist" | null;
  isLocked: boolean;
  canManage: (createdById?: string) => boolean;
  onPatchScene: (sceneId: string, patch: ShotlistRowPatch) => Promise<boolean>;
  onAddQuickShot: (payload: {
    sceneNumber: number;
    shotNumber: number;
    title: string;
    durationSec: number;
    visual: string;
    extInt: "EXT" | "INT";
    sound: boolean;
  }) => Promise<boolean>;
  onDeleteScene: (sceneId: string) => void;
  onOpenAiShotlist?: () => void;
  onDownloadPdf: () => Promise<void>;
  onError?: (msg: string) => void;
}) {
  const rows = scenes.filter((s) => s.kind !== "pdf");
  const [draftEdits, setDraftEdits] = useState<Record<string, Record<string, string>>>({});
  const draftsRef = useRef<Record<string, Record<string, string>>>({});

  const maxSceneNum = rows.reduce((m, s) => Math.max(m, s.sceneNumber ?? s.order), 0);
  const lastSceneNum = maxSceneNum > 0 ? maxSceneNum : 1;
  const maxShotInLastScene = rows
    .filter((s) => (s.sceneNumber ?? s.order) === lastSceneNum)
    .reduce((m, s) => Math.max(m, s.shotNumber ?? 1), 0);
  const uniqueSceneCount = new Set(rows.map((s) => s.sceneNumber ?? s.order)).size;

  const getField = (row: StoryboardScene, key: string, fallback: string): string =>
    draftEdits[row.id]?.[key] ?? fallback;

  const setField = (rowId: string, key: string, value: string) => {
    const nextRow = { ...(draftsRef.current[rowId] ?? {}), [key]: value };
    draftsRef.current = { ...draftsRef.current, [rowId]: nextRow };
    setDraftEdits(draftsRef.current);
  };

  const clearField = (rowId: string, key: string) => {
    if (!draftsRef.current[rowId]) return;
    const copy = { ...draftsRef.current[rowId] };
    delete copy[key];
    const next = { ...draftsRef.current };
    if (Object.keys(copy).length === 0) delete next[rowId];
    else next[rowId] = copy;
    draftsRef.current = next;
    setDraftEdits(next);
  };

  const commitText = async (
    row: StoryboardScene,
    key: "title" | "visual" | "onScreenText" | "voiceover" | "gear" | "location",
    original: string,
  ) => {
    const val = draftsRef.current[row.id]?.[key];
    if (val === undefined) return;
    const trimmed = val.trim();
    if ((key === "title" || key === "visual") && !trimmed) {
      clearField(row.id, key);
      onError?.(`${key === "title" ? "Judul shot" : "Deskripsi visual"} tidak boleh kosong.`);
      return;
    }
    if (trimmed === original.trim()) {
      clearField(row.id, key);
      return;
    }
    const ok = await onPatchScene(row.id, { [key]: trimmed });
    if (ok) clearField(row.id, key);
  };

  const commitNumber = async (
    row: StoryboardScene,
    key: "sceneNumber" | "shotNumber" | "durationSec",
    original: number,
  ) => {
    const val = draftsRef.current[row.id]?.[key];
    if (val === undefined) return;
    const rawTrimmed = val.trim().replace(",", ".");
    if (!rawTrimmed) {
      clearField(row.id, key);
      return;
    }
    const num = Number(rawTrimmed);
    if (!Number.isFinite(num) || num <= 0) {
      clearField(row.id, key);
      onError?.("Nilai angka harus lebih besar dari 0.");
      return;
    }
    if (key === "durationSec" && num > 86_400) {
      onError?.("Durasi maksimal per shot adalah 86.400 detik (24 jam).");
      return;
    }
    if ((key === "sceneNumber" || key === "shotNumber") && num > 999) {
      onError?.("Nomor scene/shot maksimal 999.");
      return;
    }
    const normalized =
      key === "durationSec" ? Math.max(0.5, Math.min(86_400, num)) : Math.max(1, Math.floor(num));
    if (normalized === original) {
      clearField(row.id, key);
      return;
    }
    const ok = await onPatchScene(row.id, { [key]: normalized });
    if (ok) clearField(row.id, key);
  };

  const handleCellKey = (
    e: React.KeyboardEvent<HTMLInputElement | HTMLTextAreaElement>,
    rowId: string,
    key: string,
    allowNewline = false,
  ) => {
    if (e.key === "Escape") {
      e.preventDefault();
      clearField(rowId, key);
      (e.currentTarget as HTMLElement).blur();
    } else if (e.key === "Enter" && !allowNewline) {
      e.preventDefault();
      (e.currentTarget as HTMLElement).blur();
    }
  };

  const addShotInLastScene = () => {
    const nextShot = maxShotInLastScene + 1;
    void onAddQuickShot({
      sceneNumber: lastSceneNum,
      shotNumber: nextShot,
      title: `Scene ${lastSceneNum} · Shot ${nextShot}`,
      durationSec: 3,
      visual: "Deskripsi visual / aksi kamera.",
      extInt: "EXT",
      sound: true,
    });
  };

  const addNewScene = () => {
    const nextScene = maxSceneNum + 1;
    void onAddQuickShot({
      sceneNumber: nextScene,
      shotNumber: 1,
      title: `Scene ${nextScene} · Shot 1`,
      durationSec: 4,
      visual: "Establishing / aksi pembuka scene baru.",
      extInt: "EXT",
      sound: true,
    });
  };

  return (
    <div className="space-y-4">
      <div className="card-warm flex flex-wrap items-center justify-between gap-3 p-4">
        <div className="flex flex-wrap items-center gap-3">
          <div className="rounded-xl bg-[#141414] px-3.5 py-2 text-white">
            <span className="block font-mono text-[9.5px] uppercase tracking-[0.08em] text-[#F6BA42]">
              Total Durasi
            </span>
            <span className="font-mono text-base font-extrabold tabular-nums">
              {formatDurationHms(rows)}
            </span>
          </div>
          <div className="text-xs text-[#5C5752]">
            <strong className="text-[#141414]">{uniqueSceneCount}</strong> scene ·{" "}
            <strong className="text-[#141414]">{rows.length}</strong> shot (bebas durasi s/d 24 jam)
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {!isLocked ? (
            <>
              <button
                type="button"
                disabled={busy || Boolean(revisingMode)}
                onClick={addShotInLastScene}
                className="inline-flex items-center gap-1.5 rounded-full border border-[#EAE6E0] bg-white px-3 py-2 text-[11px] font-semibold text-[#141414] hover:border-[#BE2930] hover:text-[#BE2930] disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Tambah Shot (Sc {lastSceneNum})</span>
              </button>
              <button
                type="button"
                disabled={busy || Boolean(revisingMode)}
                onClick={addNewScene}
                className="inline-flex items-center gap-1.5 rounded-full bg-[#BE2930] px-3 py-2 text-[11px] font-semibold text-white hover:bg-[#8E1E24] disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Scene Baru</span>
              </button>
              {onOpenAiShotlist ? (
                <button
                  type="button"
                  disabled={Boolean(revisingMode)}
                  onClick={onOpenAiShotlist}
                  className="inline-flex items-center gap-1.5 rounded-full border border-[#BE2930]/35 bg-[#FCECEC] px-3 py-2 text-[11px] font-semibold text-[#8E1E24] hover:bg-[#BE2930] hover:text-white disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer"
                >
                  {revisingMode === "shotlist" ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Wand2 className="h-3.5 w-3.5" />
                  )}
                  <span>Generate Shotlist AI</span>
                </button>
              ) : null}
            </>
          ) : null}
          <button
            type="button"
            disabled={downloadingPdf || rows.length === 0}
            onClick={() => void onDownloadPdf()}
            className="inline-flex items-center gap-1.5 rounded-full bg-[#141414] px-3.5 py-2 text-[11px] font-semibold text-white hover:bg-[#333333] disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer"
          >
            {downloadingPdf ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin text-[#F6BA42]" />
            ) : (
              <Download className="h-3.5 w-3.5 text-[#F6BA42]" />
            )}
            <span>{downloadingPdf ? "Membuat PDF..." : "Download PDF Shotlist"}</span>
          </button>
        </div>
      </div>

      {rows.length === 0 ? (
        <div className="card-warm p-8 text-center text-xs text-[#5C5752]">
          Belum ada baris shotlist. Klik <strong>Scene Baru</strong> atau{" "}
          <strong>Generate Shotlist AI</strong> untuk memulai.
        </div>
      ) : (
        <div className="card-warm overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[1120px] border-collapse text-left text-[11px]">
              <thead>
                <tr className="border-b border-[#EAE6E0] bg-[#F7F5F2] font-mono text-[10px] font-bold uppercase tracking-[0.04em] text-[#5C5752]">
                  <th className="w-[54px] px-2 py-2.5 text-center">Sc</th>
                  <th className="w-[54px] px-2 py-2.5 text-center">Sh</th>
                  <th className="w-[74px] px-2 py-2.5 text-center">Durasi</th>
                  <th className="w-[82px] px-2 py-2.5">Size</th>
                  <th className="w-[100px] px-2 py-2.5">Movement</th>
                  <th className="w-[110px] px-2 py-2.5">Gear</th>
                  <th className="w-[120px] px-2 py-2.5">Lokasi</th>
                  <th className="w-[70px] px-2 py-2.5 text-center">E/I</th>
                  <th className="min-w-[210px] px-2 py-2.5">Judul &amp; Visual</th>
                  <th className="min-w-[150px] px-2 py-2.5">Teks Layar / VO</th>
                  <th className="w-[54px] px-2 py-2.5 text-center">Audio</th>
                  <th className="w-[48px] px-2 py-2.5 text-center">Wajib</th>
                  <th className="w-[108px] px-2 py-2.5 text-center">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EAE6E0] bg-white">
                {rows.map((row, idx) => {
                  const editable = !isLocked && !revisingMode && canManage(row.createdById);
                  const scNum = row.sceneNumber ?? row.order;
                  const shNum = row.shotNumber ?? 1;
                  const labelPrefix = `Scene ${scNum} Shot ${shNum}`;
                  return (
                    <tr key={row.id} className="align-top hover:bg-[#FCFBF9]">
                      <td className="px-1.5 py-2 text-center">
                        <input
                          type="number"
                          min={1}
                          aria-label={`${labelPrefix} — nomor scene`}
                          disabled={!editable}
                          value={getField(row, "sceneNumber", String(scNum))}
                          onChange={(e) => setField(row.id, "sceneNumber", e.target.value)}
                          onBlur={() => void commitNumber(row, "sceneNumber", scNum)}
                          onKeyDown={(e) => handleCellKey(e, row.id, "sceneNumber")}
                          className="w-11 rounded-lg border border-transparent bg-[#F7F5F2] px-1 py-1 text-center font-mono text-[11px] font-bold tabular-nums text-[#141414] focus:border-[#BE2930] focus:bg-white focus:outline-none disabled:opacity-60"
                        />
                      </td>
                      <td className="px-1.5 py-2 text-center">
                        <input
                          type="number"
                          min={1}
                          aria-label={`${labelPrefix} — nomor shot`}
                          disabled={!editable}
                          value={getField(row, "shotNumber", String(shNum))}
                          onChange={(e) => setField(row.id, "shotNumber", e.target.value)}
                          onBlur={() => void commitNumber(row, "shotNumber", shNum)}
                          onKeyDown={(e) => handleCellKey(e, row.id, "shotNumber")}
                          className="w-11 rounded-lg border border-transparent bg-[#F7F5F2] px-1 py-1 text-center font-mono text-[11px] font-bold tabular-nums text-[#141414] focus:border-[#BE2930] focus:bg-white focus:outline-none disabled:opacity-60"
                        />
                      </td>
                      <td className="px-1.5 py-2 text-center">
                        <input
                          type="text"
                          inputMode="decimal"
                          aria-label={`${labelPrefix} — durasi detik`}
                          disabled={!editable}
                          value={getField(row, "durationSec", String(row.durationSec))}
                          onChange={(e) => setField(row.id, "durationSec", e.target.value)}
                          onBlur={() => void commitNumber(row, "durationSec", row.durationSec)}
                          onKeyDown={(e) => handleCellKey(e, row.id, "durationSec")}
                          className="w-14 rounded-lg border border-transparent bg-[#F7F5F2] px-1 py-1 text-center font-mono text-[11px] tabular-nums text-[#141414] focus:border-[#BE2930] focus:bg-white focus:outline-none disabled:opacity-60"
                        />
                      </td>
                      <td className="px-1.5 py-2">
                        <select
                          aria-label={`${labelPrefix} — shot size`}
                          disabled={!editable}
                          value={row.shotSize || ""}
                          onChange={(e) => void onPatchScene(row.id, { shotSize: e.target.value })}
                          className="w-full rounded-lg border border-transparent bg-[#F7F5F2] px-1 py-1 text-[11px] text-[#141414] focus:border-[#BE2930] focus:bg-white focus:outline-none disabled:opacity-60"
                        >
                          {SHOT_SIZE_OPTIONS.map((opt) => (
                            <option key={opt || "empty"} value={opt}>
                              {opt || "—"}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="px-1.5 py-2">
                        <select
                          aria-label={`${labelPrefix} — pergerakan kamera`}
                          disabled={!editable}
                          value={row.movement || ""}
                          onChange={(e) => void onPatchScene(row.id, { movement: e.target.value })}
                          className="w-full rounded-lg border border-transparent bg-[#F7F5F2] px-1 py-1 text-[11px] text-[#141414] focus:border-[#BE2930] focus:bg-white focus:outline-none disabled:opacity-60"
                        >
                          {MOVEMENT_OPTIONS.map((opt) => (
                            <option key={opt || "empty"} value={opt}>
                              {opt || "—"}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="px-1.5 py-2">
                        <input
                          aria-label={`${labelPrefix} — gear kamera`}
                          disabled={!editable}
                          placeholder="Kamera/lensa"
                          value={getField(row, "gear", row.gear || "")}
                          onChange={(e) => setField(row.id, "gear", e.target.value)}
                          onBlur={() => void commitText(row, "gear", row.gear || "")}
                          onKeyDown={(e) => handleCellKey(e, row.id, "gear")}
                          className="w-full rounded-lg border border-transparent bg-transparent px-1.5 py-1 text-[11px] text-[#141414] hover:bg-[#F7F5F2] focus:border-[#BE2930] focus:bg-white focus:outline-none disabled:opacity-60"
                        />
                      </td>
                      <td className="px-1.5 py-2">
                        <input
                          aria-label={`${labelPrefix} — lokasi`}
                          disabled={!editable}
                          placeholder="Lokasi"
                          value={getField(row, "location", row.location || "")}
                          onChange={(e) => setField(row.id, "location", e.target.value)}
                          onBlur={() => void commitText(row, "location", row.location || "")}
                          onKeyDown={(e) => handleCellKey(e, row.id, "location")}
                          className="w-full rounded-lg border border-transparent bg-transparent px-1.5 py-1 text-[11px] text-[#141414] hover:bg-[#F7F5F2] focus:border-[#BE2930] focus:bg-white focus:outline-none disabled:opacity-60"
                        />
                      </td>
                      <td className="px-1.5 py-2 text-center">
                        <select
                          aria-label={`${labelPrefix} — EXT atau INT`}
                          disabled={!editable}
                          value={row.extInt || ""}
                          onChange={(e) =>
                            void onPatchScene(row.id, {
                              extInt: e.target.value as "EXT" | "INT" | "",
                            })
                          }
                          className="w-full rounded-lg border border-transparent bg-[#F7F5F2] px-1 py-1 font-mono text-[10.5px] font-bold text-[#141414] focus:border-[#BE2930] focus:bg-white focus:outline-none disabled:opacity-60"
                        >
                          <option value="">—</option>
                          <option value="EXT">EXT</option>
                          <option value="INT">INT</option>
                        </select>
                      </td>
                      <td className="space-y-1 px-1.5 py-2">
                        <input
                          aria-label={`${labelPrefix} — judul shot`}
                          disabled={!editable}
                          value={getField(row, "title", row.title)}
                          onChange={(e) => setField(row.id, "title", e.target.value)}
                          onBlur={() => void commitText(row, "title", row.title)}
                          onKeyDown={(e) => handleCellKey(e, row.id, "title")}
                          className="w-full rounded-lg border border-transparent bg-transparent px-1.5 py-0.5 text-[11px] font-bold text-[#141414] hover:bg-[#F7F5F2] focus:border-[#BE2930] focus:bg-white focus:outline-none disabled:opacity-60"
                        />
                        <textarea
                          rows={2}
                          aria-label={`${labelPrefix} — deskripsi visual`}
                          disabled={!editable}
                          value={getField(row, "visual", row.visual)}
                          onChange={(e) => setField(row.id, "visual", e.target.value)}
                          onBlur={() => void commitText(row, "visual", row.visual)}
                          onKeyDown={(e) => handleCellKey(e, row.id, "visual", true)}
                          className="w-full resize-y rounded-lg border border-transparent bg-transparent px-1.5 py-0.5 text-[10.5px] leading-snug text-[#5C5752] hover:bg-[#F7F5F2] focus:border-[#BE2930] focus:bg-white focus:text-[#141414] focus:outline-none disabled:opacity-60"
                        />
                      </td>
                      <td className="space-y-1 px-1.5 py-2">
                        <input
                          aria-label={`${labelPrefix} — teks layar`}
                          disabled={!editable}
                          placeholder="Teks layar..."
                          value={getField(row, "onScreenText", row.onScreenText || "")}
                          onChange={(e) => setField(row.id, "onScreenText", e.target.value)}
                          onBlur={() => void commitText(row, "onScreenText", row.onScreenText || "")}
                          onKeyDown={(e) => handleCellKey(e, row.id, "onScreenText")}
                          className="w-full rounded-lg border border-transparent bg-transparent px-1.5 py-0.5 text-[10.5px] text-[#141414] hover:bg-[#F7F5F2] focus:border-[#BE2930] focus:bg-white focus:outline-none disabled:opacity-60"
                        />
                        <input
                          aria-label={`${labelPrefix} — voiceover`}
                          disabled={!editable}
                          placeholder="Voiceover..."
                          value={getField(row, "voiceover", row.voiceover || "")}
                          onChange={(e) => setField(row.id, "voiceover", e.target.value)}
                          onBlur={() => void commitText(row, "voiceover", row.voiceover || "")}
                          onKeyDown={(e) => handleCellKey(e, row.id, "voiceover")}
                          className="w-full rounded-lg border border-transparent bg-transparent px-1.5 py-0.5 text-[10.5px] text-[#5C5752] hover:bg-[#F7F5F2] focus:border-[#BE2930] focus:bg-white focus:text-[#141414] focus:outline-none disabled:opacity-60"
                        />
                      </td>
                      <td className="px-1.5 py-2 text-center">
                        <button
                          type="button"
                          aria-pressed={Boolean(row.sound)}
                          disabled={!editable || busy}
                          onClick={() => void onPatchScene(row.id, { sound: !row.sound })}
                          aria-label={`${labelPrefix} — ${row.sound ? "audio langsung aktif" : "VO / tanpa audio langsung"}`}
                          title={row.sound ? "Audio langsung (YA)" : "VO / B-roll"}
                          className={`inline-flex h-8 w-8 items-center justify-center rounded-full border cursor-pointer disabled:cursor-not-allowed disabled:opacity-50 ${
                            row.sound
                              ? "border-[#6DA06F] bg-[#ECF4EC] text-[#1D5A22]"
                              : "border-[#D5CFC6] bg-white text-[#6B655E]"
                          }`}
                        >
                          <Mic className="h-3.5 w-3.5" />
                        </button>
                      </td>
                      <td className="px-1.5 py-2 text-center">
                        <button
                          type="button"
                          aria-pressed={Boolean(row.preferred)}
                          disabled={!editable || busy}
                          onClick={() => void onPatchScene(row.id, { preferred: !row.preferred })}
                          aria-label={`${labelPrefix} — ${row.preferred ? "shot wajib" : "shot opsional"}`}
                          title={row.preferred ? "Wajib ambil" : "Opsional"}
                          className={`inline-flex h-8 w-8 items-center justify-center rounded-full border cursor-pointer disabled:cursor-not-allowed disabled:opacity-50 ${
                            row.preferred
                              ? "border-[#F6BA42] bg-[#FEF6E4] text-[#8B420F]"
                              : "border-[#D5CFC6] bg-white text-[#6B655E]"
                          }`}
                        >
                          <Star className={`h-3.5 w-3.5 ${row.preferred ? "fill-[#F6BA42]" : ""}`} />
                        </button>
                      </td>
                      <td className="px-1.5 py-2">
                        <div className="flex items-center justify-center gap-1">
                          <button
                            type="button"
                            disabled={!editable || busy || idx === 0}
                            onClick={() => void onPatchScene(row.id, { move: "up", nonPdfOnly: true })}
                            aria-label={`Naikkan ${labelPrefix}`}
                            className="inline-flex h-7 w-7 items-center justify-center rounded-full border border-[#EAE6E0] bg-white text-[#141414] hover:bg-[#F7F5F2] disabled:cursor-not-allowed disabled:opacity-35 cursor-pointer"
                          >
                            <ArrowUp className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={!editable || busy || idx === rows.length - 1}
                            onClick={() => void onPatchScene(row.id, { move: "down", nonPdfOnly: true })}
                            aria-label={`Turunkan ${labelPrefix}`}
                            className="inline-flex h-7 w-7 items-center justify-center rounded-full border border-[#EAE6E0] bg-white text-[#141414] hover:bg-[#F7F5F2] disabled:cursor-not-allowed disabled:opacity-35 cursor-pointer"
                          >
                            <ArrowDown className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={!editable || busy}
                            onClick={() => onDeleteScene(row.id)}
                            aria-label={`Hapus ${labelPrefix}`}
                            className="inline-flex h-7 w-7 items-center justify-center rounded-full text-[#5C5752] hover:bg-[#FCECEC] hover:text-[#8E1E24] disabled:cursor-not-allowed disabled:opacity-35 cursor-pointer"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
