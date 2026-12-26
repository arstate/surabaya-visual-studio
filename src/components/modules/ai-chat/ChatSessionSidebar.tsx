"use client";

import { MessageSquarePlus, Minimize2, PanelLeftClose, Trash2, X } from "lucide-react";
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
    <div className="flex h-full flex-col bg-[#10100F] text-[#ECE8E0]">
      <div className="flex h-14 shrink-0 items-center justify-between gap-2 border-b border-[#22201D] px-3.5">
        <span className="text-xs font-semibold tracking-tight text-[#D8D3CA]">Riwayat</span>
        <button
          type="button"
          onClick={onClose}
          title="Tutup panel riwayat"
          aria-label="Tutup panel riwayat"
          className="ai-btn-press inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg text-[#8F8A82] hover:bg-white/10 hover:text-white"
        >
          <PanelLeftClose className="hidden h-3.5 w-3.5 md:block" />
          <X className="h-3.5 w-3.5 md:hidden" />
        </button>
      </div>

      <div className="p-2.5">
        <button
          type="button"
          onClick={onNewSession}
          className="ai-btn-press flex h-9 w-full cursor-pointer items-center gap-2 rounded-xl border border-[#2C2A26] bg-[#181715] px-3 text-xs font-semibold text-[#F4F1EC] hover:border-[#F6BA42]/50 hover:bg-[#1F1E1B]"
        >
          <MessageSquarePlus className="h-3.5 w-3.5 text-[#F6BA42]" />
          <span>Obrolan Baru</span>
        </button>
      </div>

      <div className="ai-dark-scroll flex-1 overflow-y-auto px-2.5 pb-3">
        {loadingSessions ? (
          <p className="px-2 py-6 text-center text-[11px] text-[#7D776F]">Memuat riwayat…</p>
        ) : sessions.length === 0 ? (
          <p className="px-2 py-6 text-center text-[11px] leading-relaxed text-[#7D776F]">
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
                      ? "bg-[#22201C] text-[#F4F1EC]"
                      : "text-[#B8B2A9] hover:bg-white/5 hover:text-[#ECE8E0]"
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => onSelectSession(s.id)}
                    className="ai-btn-press min-w-0 flex-1 cursor-pointer text-left"
                  >
                    <p className="truncate text-xs font-medium leading-snug">{s.title}</p>
                    <p className="mt-0.5 truncate text-[10px] text-[#7D776F]">
                      {s.messageCount} pesan · {formatSessionTime(s.updatedAt)}
                    </p>
                  </button>
                  {confirmDeleteId === s.id ? (
                    <div className="flex shrink-0 items-center gap-1">
                      <button
                        type="button"
                        onClick={() => onDeleteSession(s.id)}
                        className="rounded-md bg-[#BE2930] px-1.5 py-0.5 text-[10px] font-semibold text-white hover:bg-[#8E1E24] cursor-pointer"
                      >
                        Hapus
                      </button>
                      <button
                        type="button"
                        onClick={() => onConfirmDelete(null)}
                        className="rounded-md bg-white/10 px-1.5 py-0.5 text-[10px] font-medium text-[#D8D3CA] hover:bg-white/20 cursor-pointer"
                      >
                        Batal
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => onConfirmDelete(s.id)}
                      aria-label={`Hapus ${s.title}`}
                      className="ai-btn-press inline-flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded-md text-[#7D776F] opacity-100 hover:bg-[#BE2930]/25 hover:text-[#EF844F] md:opacity-0 md:group-hover:opacity-100"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {activeSessionId && messageCount >= 3 ? (
        <div className="border-t border-[#22201D] p-2.5">
          <button
            type="button"
            disabled={compacting}
            onClick={onCompactNow}
            className="ai-btn-press flex h-8 w-full cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-[#2C2A26] bg-[#181715] px-2.5 text-[11px] font-medium text-[#C9C3BA] hover:border-[#F6BA42]/45 hover:text-white disabled:opacity-50"
          >
            <Minimize2 className={`h-3 w-3 ${compacting ? "animate-pulse" : ""}`} />
            <span>{compacting ? "Meringkas…" : "Ringkas Percakapan"}</span>
          </button>
        </div>
      ) : null}
    </div>
  );
}
