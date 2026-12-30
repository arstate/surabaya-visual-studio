"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Bookmark, Check, FolderKanban, FolderPlus, Loader2, X } from "lucide-react";
import type { SavedCollection } from "@/lib/db/saved-refs";
import type { IgRefPost } from "@/lib/ig-references";
import type { ReviewProject } from "@/types/studio";

export function SaveReferenceModal({
  post,
  collections,
  projects,
  onClose,
  onSaveToCollection,
  onCreateCollection,
  onSaveToProjectMoodboard,
}: {
  post: IgRefPost | null;
  collections: SavedCollection[];
  projects: ReviewProject[];
  onClose: () => void;
  onSaveToCollection: (collectionId: string, post: IgRefPost) => Promise<void>;
  onCreateCollection: (name: string) => Promise<SavedCollection | null>;
  onSaveToProjectMoodboard: (projectId: string, post: IgRefPost) => Promise<boolean>;
}) {
  const [mounted, setMounted] = useState(false);
  const [dest, setDest] = useState<"koleksi" | "proyek">("koleksi");
  const [selectedColId, setSelectedColId] = useState("");
  const [selectedProjectId, setSelectedProjectId] = useState("");
  const [newColName, setNewColName] = useState("");
  const [creatingCol, setCreatingCol] = useState(false);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState("");
  const [err, setErr] = useState("");

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    setNotice("");
    setErr("");
    if (collections.length > 0 && !selectedColId) {
      setSelectedColId(collections[0].id);
    }
    if (projects.length > 0 && !selectedProjectId) {
      setSelectedProjectId(projects[0].id);
    }
  }, [post, collections, projects, selectedColId, selectedProjectId]);

  useEffect(() => {
    if (!post) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [post, onClose]);

  if (!post || !mounted) return null;

  const handleCreateCol = async () => {
    if (newColName.trim().length < 2) return;
    setCreatingCol(true);
    try {
      const created = await onCreateCollection(newColName.trim());
      if (created) {
        setSelectedColId(created.id);
        setNewColName("");
      }
    } finally {
      setCreatingCol(false);
    }
  };

  const handleConfirmSave = async () => {
    setSaving(true);
    setErr("");
    setNotice("");
    try {
      if (dest === "koleksi") {
        const targetCol = selectedColId || collections[0]?.id || "col-referensi-visual";
        await onSaveToCollection(targetCol, post);
        const colName = collections.find((c) => c.id === targetCol)?.name || "Koleksi";
        setNotice(`Tersimpan ke "${colName}"`);
      } else {
        if (!selectedProjectId) {
          setErr("Pilih proyek tujuan terlebih dahulu.");
          return;
        }
        const ok = await onSaveToProjectMoodboard(selectedProjectId, post);
        if (!ok) {
          setErr("Gagal menyimpan ke moodboard proyek.");
          return;
        }
        const projName = projects.find((p) => p.id === selectedProjectId)?.title || "Proyek";
        setNotice(`Masuk ke Moodboard "${projName}"`);
      }
    } finally {
      setSaving(false);
    }
  };

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Simpan referensi konten"
      className="ai-backdrop-in fixed inset-0 z-[130] flex items-center justify-center bg-[#141414]/50 p-4"
      onClick={onClose}
    >
      <div
        className="ai-modal-in w-full max-w-md rounded-[24px] border border-[#EAE6E0] bg-white p-5 shadow-2xl space-y-4"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-2 border-b border-[#EAE6E0] pb-3">
          <div className="min-w-0">
            <p className="text-xs font-bold text-[#141414]">Simpan Referensi Ini</p>
            <p className="mt-0.5 truncate text-[11px] text-[#5C5752]">
              {post.accountLabel} · {post.title}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup popup simpan"
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-[#5C5752] hover:bg-[#F7F5F2] cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Target Destination Switch */}
        <div className="grid grid-cols-2 gap-1.5 rounded-full border border-[#EAE6E0] bg-[#F7F5F2] p-1">
          <button
            type="button"
            onClick={() => {
              setDest("koleksi");
              setNotice("");
              setErr("");
            }}
            className={`inline-flex items-center justify-center gap-1.5 rounded-full px-3 py-1.5 text-[11px] font-semibold cursor-pointer ${
              dest === "koleksi" ? "bg-[#141414] text-white" : "text-[#5C5752] hover:text-[#141414]"
            }`}
          >
            <Bookmark className="h-3.5 w-3.5" />
            <span>Koleksi Radar</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setDest("proyek");
              setNotice("");
              setErr("");
            }}
            className={`inline-flex items-center justify-center gap-1.5 rounded-full px-3 py-1.5 text-[11px] font-semibold cursor-pointer ${
              dest === "proyek" ? "bg-[#141414] text-white" : "text-[#5C5752] hover:text-[#141414]"
            }`}
          >
            <FolderKanban className="h-3.5 w-3.5" />
            <span>Moodboard Proyek</span>
          </button>
        </div>

        {dest === "koleksi" ? (
          <div className="space-y-2.5">
            <p className="text-[11px] font-semibold text-[#5C5752]">Pilih Kelompok Koleksi</p>
            <div className="flex flex-wrap gap-1.5 max-h-32 overflow-y-auto">
              {collections.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setSelectedColId(c.id)}
                  className={`rounded-full border px-3 py-1 text-[11px] font-semibold cursor-pointer ${
                    selectedColId === c.id
                      ? "border-[#141414] bg-[#141414] text-white"
                      : "border-[#EAE6E0] bg-[#FCFBF9] text-[#5C5752] hover:text-[#141414]"
                  }`}
                >
                  {c.name} ({c.itemCount})
                </button>
              ))}
            </div>
            <div className="flex gap-1.5 pt-1">
              <input
                value={newColName}
                onChange={(e) => setNewColName(e.target.value)}
                placeholder="Buat kelompok baru..."
                className="min-w-0 flex-1 rounded-full border border-[#EAE6E0] bg-[#F7F5F2] px-3 py-1.5 text-[11px] text-[#141414] focus:border-[#BE2930] focus:bg-white focus:outline-none"
              />
              <button
                type="button"
                disabled={creatingCol || newColName.trim().length < 2}
                onClick={() => void handleCreateCol()}
                className="inline-flex items-center gap-1 rounded-full border border-[#EAE6E0] bg-white px-3 py-1.5 text-[11px] font-semibold text-[#141414] hover:bg-[#F7F5F2] disabled:opacity-40 cursor-pointer"
              >
                <FolderPlus className="h-3 w-3" />
                <span>Buat</span>
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-2">
            <p className="text-[11px] font-semibold text-[#5C5752]">
              Masukkan langsung ke Moodboard proyek:
            </p>
            {projects.length === 0 ? (
              <p className="rounded-xl border border-dashed border-[#EAE6E0] bg-[#F7F5F2] p-3 text-center text-[11px] text-[#5C5752]">
                Belum ada proyek aktif.
              </p>
            ) : (
              <div className="max-h-48 space-y-1.5 overflow-y-auto pr-1">
                {projects.slice(0, 25).map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => setSelectedProjectId(p.id)}
                    className={`flex w-full items-center justify-between gap-2 rounded-xl border px-3 py-2 text-left text-xs cursor-pointer ${
                      selectedProjectId === p.id
                        ? "border-[#BE2930] bg-[#FCECEC]/70 font-semibold text-[#8E1E24]"
                        : "border-[#EAE6E0] bg-[#FCFBF9] text-[#141414] hover:bg-[#F7F5F2]"
                    }`}
                  >
                    <span className="truncate">{p.title}</span>
                    {p.code ? (
                      <span className="shrink-0 rounded bg-white px-1.5 py-0.5 font-mono text-[10px] text-[#5C5752]">
                        {p.code}
                      </span>
                    ) : null}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        {err ? <p className="text-[11px] font-semibold text-[#8E1E24]">{err}</p> : null}
        {notice ? (
          <p className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#1E4D2B]">
            <Check className="h-3.5 w-3.5" />
            <span>{notice}</span>
          </p>
        ) : null}

        <div className="flex justify-end gap-2 border-t border-[#EAE6E0] pt-3">
          <button
            type="button"
            onClick={onClose}
            className="rounded-full border border-[#EAE6E0] bg-white px-4 py-2 text-xs font-semibold text-[#5C5752] hover:text-[#141414] cursor-pointer"
          >
            Tutup
          </button>
          <button
            type="button"
            disabled={saving || (dest === "proyek" && projects.length === 0)}
            onClick={() => void handleConfirmSave()}
            className="inline-flex items-center gap-1.5 rounded-full bg-[#BE2930] px-4 py-2 text-xs font-semibold text-white hover:bg-[#8E1E24] disabled:opacity-50 cursor-pointer"
          >
            {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Bookmark className="h-3.5 w-3.5" />}
            <span>Simpan Sekarang</span>
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
