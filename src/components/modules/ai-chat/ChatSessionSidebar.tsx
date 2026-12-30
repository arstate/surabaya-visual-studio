"use client";

import { useMemo, useState } from "react";
import {
  Check,
  Download,
  MessageSquarePlus,
  Minimize2,
  PanelLeftClose,
  Pencil,
  Search,
  Trash2,
  X,
} from "lucide-react";
import { ConfirmDeleteModal } from "@/components/ui/ConfirmDeleteModal";
import { formatSessionTime } from "./chat-config";
import type { ChatSessionSummary } from "@/types/studio";

export function ChatSessionSidebar({
  sessions,
  activeSessionId,
  loadingSessions,
  confirmDeleteId,
  compacting,
  messageCount,
  tokenEstimate,
  onClose,
  onNewSession,
  onSelectSession,
  onRenameSession,
  onConfirmDelete,
  onDeleteSession,
  onCompactNow,
  onExportSession,
}: {
  sessions: ChatSessionSummary[];
  activeSessionId: string | null;
  loadingSessions: boolean;
  confirmDeleteId: string | null;
  compacting: boolean;
  messageCount: number;
  tokenEstimate: number;
  onClose: () => void;
  onNewSession: () => void;
  onSelectSession: (id: string) => void;
  onRenameSession: (id: string, title: string) => Promise<boolean>;
  onConfirmDelete: (id: string | null) => void;
  onDeleteSession: (id: string) => Promise<boolean>;
  onCompactNow: () => void;
  onExportSession: () => void;
}) {
  const [searchQuery, setSearchQuery] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingTitle, setEditingTitle] = useState("");
  const [deleting, setDeleting] = useState(false);

  const filteredSessions = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return sessions;
    return sessions.filter((s) => s.title.toLowerCase().includes(q));
  }, [sessions, searchQuery]);

  const tokenPct = Math.min(100, Math.round((tokenEstimate / 1_000_000) * 100));

  const saveRename = async (id: string) => {
    const clean = editingTitle.trim();
    if (!clean) {
      setEditingId(null);
      return;
    }
    const ok = await onRenameSession(id, clean);
    if (ok) setEditingId(null);
  };

  return (
    <div className="flex h-full flex-col bg-white text-[#141414]">
      <div className="flex h-14 shrink-0 items-center justify-between gap-2 border-b border-[#EAE6E0] px-3.5">
        <span className="text-xs font-semibold tracking-tight text-[#141414]">Riwayat</span>
        <button
          type="button"
          onClick={onClose}
          title="Tutup panel riwayat"
          aria-label="Tutup panel riwayat"
          className="ai-btn-press inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg text-[#5C5752] hover:bg-[#F7F5F2] hover:text-[#141414]"
        >
          <PanelLeftClose className="hidden h-3.5 w-3.5 md:block" />
          <X className="h-3.5 w-3.5 md:hidden" />
        </button>
      </div>

      <div className="space-y-2 p-2.5">
        <button
          type="button"
          onClick={onNewSession}
          className="ai-btn-press flex h-9 w-full cursor-pointer items-center gap-2 rounded-xl border border-[#EAE6E0] bg-[#F7F5F2] px-3 text-xs font-semibold text-[#141414] hover:border-[#BE2930]/40 hover:bg-white"
        >
          <MessageSquarePlus className="h-3.5 w-3.5 text-[#BE2930]" />
          <span>Obrolan Baru</span>
        </button>

        {sessions.length > 2 ? (
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3 w-3 -translate-y-1/2 text-[#8E877E]" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari riwayat..."
              className="h-8 w-full rounded-lg border border-[#EAE6E0] bg-[#FCFBF9] pl-7 pr-6 text-[11px] text-[#141414] placeholder:text-[#8E877E] focus:border-[#BE2930] focus:outline-none"
            />
            {searchQuery ? (
              <button
                type="button"
                onClick={() => setSearchQuery("")}
                aria-label="Hapus pencarian riwayat"
                className="absolute right-1.5 top-1/2 -translate-y-1/2 cursor-pointer text-[#8E877E] hover:text-[#141414]"
              >
                <X className="h-3 w-3" />
              </button>
            ) : null}
          </div>
        ) : null}
      </div>

      <div className="ai-dark-scroll flex-1 overflow-y-auto px-2.5 pb-3">
        {loadingSessions ? (
          <p className="px-2 py-6 text-center text-[11px] text-[#5C5752]">Memuat riwayat…</p>
        ) : filteredSessions.length === 0 ? (
          <p className="px-2 py-6 text-center text-[11px] leading-relaxed text-[#5C5752]">
            {searchQuery ? "Tidak ada sesi yang cocok." : "Belum ada riwayat percakapan."}
          </p>
        ) : (
          <div className="space-y-1">
            {filteredSessions.map((s) => {
              const isCurrent = s.id === activeSessionId;
              const isEditing = editingId === s.id;
              return (
                <div
                  key={s.id}
                  className={`group flex items-center gap-1 rounded-xl px-2.5 py-2 transition-[background-color,color] duration-200 ${
                    isCurrent
                      ? "bg-[#FCECEC] text-[#8E1E24]"
                      : "text-[#5C5752] hover:bg-[#F7F5F2] hover:text-[#141414]"
                  }`}
                >
                  {isEditing ? (
                    <form
                      className="flex min-w-0 flex-1 items-center gap-1"
                      onSubmit={(e) => {
                        e.preventDefault();
                        void saveRename(s.id);
                      }}
                    >
                      <input
                        type="text"
                        autoFocus
                        value={editingTitle}
                        onChange={(e) => setEditingTitle(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Escape") setEditingId(null);
                        }}
                        className="h-6 min-w-0 flex-1 rounded-md border border-[#BE2930]/50 bg-white px-1.5 text-xs text-[#141414] focus:outline-none"
                      />
                      <button
                        type="submit"
                        aria-label="Simpan judul"
                        className="inline-flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded-md bg-[#BE2930] text-white"
                      >
                        <Check className="h-3 w-3" />
                      </button>
                    </form>
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={() => onSelectSession(s.id)}
                        className="ai-btn-press min-w-0 flex-1 cursor-pointer text-left"
                      >
                        <p className="truncate text-xs font-medium leading-snug">{s.title}</p>
                        <p className="mt-0.5 truncate text-[10px] text-[#5C5752]">
                          {s.messageCount} pesan · {formatSessionTime(s.updatedAt)}
                        </p>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setEditingId(s.id);
                          setEditingTitle(s.title);
                        }}
                        aria-label={`Ubah judul ${s.title}`}
                        className="ai-btn-press inline-flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded-md text-[#5C5752] opacity-100 hover:bg-white hover:text-[#141414] md:opacity-0 md:group-hover:opacity-100"
                      >
                        <Pencil className="h-3 w-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onConfirmDelete(s.id)}
                        aria-label={`Hapus ${s.title}`}
                        className="ai-btn-press inline-flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded-md text-[#5C5752] opacity-100 hover:bg-[#FCECEC] hover:text-[#BE2930] md:opacity-0 md:group-hover:opacity-100"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {activeSessionId && messageCount > 0 ? (
        <div className="space-y-2 border-t border-[#EAE6E0] p-2.5">
          <div className="px-1">
            <div className="flex items-center justify-between text-[10px] text-[#5C5752]">
              <span>Konteks sesi</span>
              <span className="tabular-nums font-medium">
                {tokenEstimate.toLocaleString("id-ID")} / 1jt ({tokenPct}%)
              </span>
            </div>
            <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-[#F2EFEA]">
              <div
                className="h-full rounded-full bg-[#BE2930] transition-all duration-300"
                style={{ width: `${tokenPct}%` }}
              />
            </div>
          </div>

          <div className="flex gap-1.5">
            {messageCount >= 3 ? (
              <button
                type="button"
                disabled={compacting}
                onClick={onCompactNow}
                className="ai-btn-press flex h-8 flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-[#EAE6E0] bg-[#F7F5F2] px-2 text-[11px] font-medium text-[#141414] hover:border-[#BE2930]/40 hover:bg-white disabled:opacity-50"
              >
                <Minimize2 className={`h-3 w-3 ${compacting ? "animate-pulse" : ""}`} />
                <span>{compacting ? "Meringkas…" : "Ringkas"}</span>
              </button>
            ) : null}
            <button
              type="button"
              onClick={onExportSession}
              title="Unduh percakapan sebagai Markdown"
              className="ai-btn-press flex h-8 flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-[#EAE6E0] bg-[#F7F5F2] px-2 text-[11px] font-medium text-[#141414] hover:border-[#BE2930]/40 hover:bg-white"
            >
              <Download className="h-3 w-3" />
              <span>Ekspor MD</span>
            </button>
          </div>
        </div>
      ) : null}

      <ConfirmDeleteModal
        open={Boolean(confirmDeleteId)}
        title="Hapus Sesi Agent Only?"
        description="Riwayat percakapan di sesi ini akan dihapus permanen."
        busy={deleting}
        onCancel={() => {
          if (!deleting) onConfirmDelete(null);
        }}
        onConfirm={() => {
          if (!confirmDeleteId || deleting) return;
          setDeleting(true);
          void onDeleteSession(confirmDeleteId).finally(() => {
            setDeleting(false);
          });
        }}
      />
    </div>
  );
}
