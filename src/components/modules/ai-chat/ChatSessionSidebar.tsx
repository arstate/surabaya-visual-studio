"use client";

import { MessageSquarePlus, Minimize2, PanelLeftClose, Trash2, X } from "lucide-react";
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
  onClose,
  onNewSession,
  onSelectSession,
  onConfirmDelete,
  onDeleteSession,
  onCompactNow,
}: {
  sessions: ChatSessionSummary[];
  activeSessionId: string | null;
  loadingSessions: boolean;
  confirmDeleteId: string | null;
  compacting: boolean;
  messageCount: number;
  onClose: () => void;
  onNewSession: () => void;
  onSelectSession: (id: string) => void;
  onConfirmDelete: (id: string | null) => void;
  onDeleteSession: (id: string) => void;
  onCompactNow: () => void;
}) {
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

      <div className="p-2.5">
        <button
          type="button"
          onClick={onNewSession}
          className="ai-btn-press flex h-9 w-full cursor-pointer items-center gap-2 rounded-xl border border-[#EAE6E0] bg-[#F7F5F2] px-3 text-xs font-semibold text-[#141414] hover:border-[#BE2930]/40 hover:bg-white"
        >
          <MessageSquarePlus className="h-3.5 w-3.5 text-[#BE2930]" />
          <span>Obrolan Baru</span>
        </button>
      </div>

      <div className="ai-dark-scroll flex-1 overflow-y-auto px-2.5 pb-3">
        {loadingSessions ? (
          <p className="px-2 py-6 text-center text-[11px] text-[#5C5752]">Memuat riwayat…</p>
        ) : sessions.length === 0 ? (
          <p className="px-2 py-6 text-center text-[11px] leading-relaxed text-[#5C5752]">
            Belum ada riwayat percakapan.
          </p>
        ) : (
          <div className="space-y-1">
            {sessions.map((s) => {
              const isCurrent = s.id === activeSessionId;
              return (
                <div
                  key={s.id}
                  className={`group flex items-center gap-1.5 rounded-xl px-2.5 py-2 transition-[background-color,color,transform] duration-250 ease-[cubic-bezier(0.16,1,0.3,1)] ${
                    isCurrent
                      ? "bg-[#FCECEC] text-[#8E1E24]"
                      : "text-[#5C5752] hover:bg-[#F7F5F2] hover:text-[#141414]"
                  }`}
                >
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
                    onClick={() => onConfirmDelete(s.id)}
                    aria-label={`Hapus ${s.title}`}
                    className="ai-btn-press inline-flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded-md text-[#5C5752] opacity-100 hover:bg-[#FCECEC] hover:text-[#BE2930] md:opacity-0 md:group-hover:opacity-100"
                  >
                    <Trash2 className="h-3 w-3" />
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {activeSessionId && messageCount >= 3 ? (
        <div className="border-t border-[#EAE6E0] p-2.5">
          <button
            type="button"
            disabled={compacting}
            onClick={onCompactNow}
            className="ai-btn-press flex h-8 w-full cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-[#EAE6E0] bg-[#F7F5F2] px-2.5 text-[11px] font-medium text-[#141414] hover:border-[#BE2930]/40 hover:bg-white disabled:opacity-50"
          >
            <Minimize2 className={`h-3 w-3 ${compacting ? "animate-pulse" : ""}`} />
            <span>{compacting ? "Meringkas…" : "Ringkas Percakapan"}</span>
          </button>
        </div>
      ) : null}

      <ConfirmDeleteModal
        open={Boolean(confirmDeleteId)}
        title="Hapus Sesi AI Chat?"
        description="Riwayat percakapan di sesi ini akan dihapus permanen."
        onCancel={() => onConfirmDelete(null)}
        onConfirm={() => {
          if (!confirmDeleteId) return;
          onDeleteSession(confirmDeleteId);
          onConfirmDelete(null);
        }}
      />
    </div>
  );
}
