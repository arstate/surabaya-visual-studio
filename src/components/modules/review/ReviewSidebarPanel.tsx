"use client";

import { useState } from "react";
import Link from "next/link";
import { CheckCircle2, MessageSquarePlus, Reply, RotateCcw, Send } from "lucide-react";
import { ProfileAvatar } from "@/components/ui/ProfileAvatar";
import { formatShortDateId, formatTimeWib } from "@/lib/format";
import { formatUserRoles } from "@/lib/roles";
import type { PublicUserProfile, ReviewProject, ReviewVersion } from "@/types/studio";

export function ReviewSidebarPanel({
  project,
  activeProfile,
  activeVersionObj,
  safeSlideIdx,
  isApproved,
  isSelfProject,
  hasReviewerRole,
  canApprove,
  canRevoke,
  canRequestRevisi,
  submitting,
  commentText,
  versionNote,
  savingVersion,
  onCommentTextChange,
  onVersionNoteChange,
  onDecision,
  onAddComment,
  onReplyComment,
  onToggleComment,
  onSelectVersion,
  onSaveVersion,
  onSwitchAccount,
}: {
  project: ReviewProject;
  activeProfile: PublicUserProfile;
  activeVersionObj: ReviewVersion | undefined;
  safeSlideIdx: number;
  isApproved: boolean;
  isSelfProject: boolean;
  hasReviewerRole: boolean;
  canApprove: boolean;
  canRevoke: boolean;
  canRequestRevisi: boolean;
  submitting: boolean;
  commentText: string;
  versionNote: string;
  savingVersion: boolean;
  onCommentTextChange: (val: string) => void;
  onVersionNoteChange: (val: string) => void;
  onDecision: (action: "acc" | "revisi") => Promise<void>;
  onAddComment: (e: React.FormEvent) => Promise<void>;
  onReplyComment: (parentCommentId: string, text: string) => Promise<boolean>;
  onToggleComment: (commentId: string, nextStatus: "terbuka" | "selesai") => Promise<void>;
  onSelectVersion: (version: number) => void;
  onSaveVersion: () => Promise<void>;
  onSwitchAccount: () => Promise<void>;
}) {
  const [replyOpenId, setReplyOpenId] = useState<string | null>(null);
  const [replyDraft, setReplyDraft] = useState("");
  return (
    <div className="min-w-0 space-y-4 lg:sticky lg:top-4">
      <div className="card-warm p-5">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-sm font-bold text-[#141414]">Keputusan Penilai</h2>
            <p className="mt-0.5 text-xs text-[#5C5752]">
              {isApproved
                ? `Sudah di-ACC oleh ${project.approvedBy || "Reviewer"} (cukup 1 Reviewer/Atasan).`
                : "Cukup 1 Reviewer / Atasan (Mas Sandy, Mas Reza, atau Mas Ilham) klik ACC."}
            </p>
          </div>
          <Link
            href="/?tab=profil"
            className="shrink-0 text-[11px] font-semibold text-[#8E1E24] hover:underline"
          >
            Ganti Akun / Profil
          </Link>
        </div>

        <div className="mt-3 flex items-center justify-between gap-2.5 rounded-xl border border-[#EAE6E0] bg-[#F7F5F2] p-2.5">
          <div className="flex min-w-0 items-center gap-2.5">
            <ProfileAvatar name={activeProfile.name} src={activeProfile.avatarPath} size="sm" />
            <div className="min-w-0">
              <p className="truncate text-xs font-bold text-[#141414]">{activeProfile.name}</p>
              <p className="truncate text-[10.5px] text-[#5C5752]">
                {formatUserRoles(activeProfile.roles ?? activeProfile.role)}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => void onSwitchAccount()}
            className="shrink-0 rounded-full border border-[#EAE6E0] bg-white px-2.5 py-1 text-[10.5px] font-semibold text-[#141414] hover:border-[#BE2930]/50 cursor-pointer"
          >
            Ganti Akun
          </button>
        </div>

        <div className="mt-3 flex flex-wrap gap-2">
          <button
            type="button"
            disabled={submitting || !canApprove}
            onClick={() => void onDecision("acc")}
            title={
              canApprove
                ? "Setujui dan buka unduhan file asli"
                : isSelfProject
                  ? "Pembuat proyek tidak dapat memberi ACC untuk karyanya sendiri"
                  : "Ganti ke profil Reviewer / Atasan untuk memberi ACC akhir"
            }
            className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-full bg-[#6DA06F] px-4 py-2.5 text-xs font-bold text-[#141414] hover:bg-[#5D8E5F] disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer"
          >
            <CheckCircle2 className="h-4 w-4" />
            <span>
              {canApprove
                ? "ACC & Buka Unduhan"
                : isSelfProject
                  ? "ACC (Tidak Bisa Sendiri)"
                  : "ACC (Khusus Reviewer)"}
            </span>
          </button>
          <button
            type="button"
            disabled={submitting || !canRequestRevisi}
            title={
              isApproved && !canRevoke
                ? "Draf sudah ACC; hanya Admin IKP atau Reviewer / Atasan yang dapat membuka ulang revisi"
                : !canRequestRevisi
                  ? "Hanya PIC proyek, Admin IKP, atau Reviewer yang dapat meminta revisi"
                  : "Kembalikan status proyek ke Perlu Revisi"
            }
            onClick={() => void onDecision("revisi")}
            className="inline-flex items-center justify-center gap-1.5 rounded-full border border-[#EAE6E0] bg-white px-4 py-2.5 text-xs font-semibold text-[#141414] hover:bg-[#F7F5F2] disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span>Minta Revisi</span>
          </button>
        </div>

        {!canApprove ? (
          <p className="mt-2 text-[11px] font-medium text-[#8B420F]">
            {isSelfProject && hasReviewerRole ? (
              <>Anda pembuat proyek ini, sehingga ACC akhir wajib diberikan oleh Reviewer / Atasan lain.</>
            ) : (
              <>
                Peran aktif: <strong>{formatUserRoles(activeProfile.roles ?? activeProfile.role)}</strong>. Tombol ACC akhir
                {isApproved && !canRevoke ? " dan revisi pasca-ACC" : ""} hanya untuk{" "}
                <strong>Reviewer / Atasan</strong>.
              </>
            )}
          </p>
        ) : null}
      </div>

      <div className="card-warm p-5">
        <h2 className="text-sm font-bold text-[#141414]">
          Catatan Revisi ({project.comments.length})
        </h2>

        <form onSubmit={(e) => void onAddComment(e)} className="mt-3 space-y-2.5">
          <textarea
            rows={2}
            value={commentText}
            onChange={(e) => onCommentTextChange(e.target.value)}
            placeholder={`Tulis catatan untuk Slide ${String(safeSlideIdx + 1).padStart(2, "0")}...`}
            className="w-full rounded-xl border border-[#EAE6E0] bg-[#F7F5F2] p-3 text-xs text-[#141414] focus:border-[#BE2930] focus:bg-white focus:outline-none"
          />
          <button
            type="submit"
            disabled={submitting}
            className="inline-flex items-center gap-1.5 rounded-full bg-[#BE2930] px-4 py-2 text-xs font-semibold text-white hover:bg-[#8E1E24] cursor-pointer"
          >
            <MessageSquarePlus className="h-3.5 w-3.5" />
            <span>Kirim Catatan Slide {String(safeSlideIdx + 1).padStart(2, "0")}</span>
          </button>
        </form>

        <div className="mt-4 space-y-2.5">
          {project.comments.length === 0 ? (
            <p className="rounded-xl border border-dashed border-[#EAE6E0] bg-[#F7F5F2] p-4 text-center text-xs text-[#5C5752]">
              Belum ada catatan revisi.
            </p>
          ) : (
            project.comments.map((c) => {
              const commentVersion =
                [...project.versions]
                  .sort((a, b) => a.version - b.version)
                  .filter((v) => v.createdAt <= c.createdAt)
                  .pop()?.version ?? project.versions[0]?.version ?? 1;
              return (
                <div
                  key={c.id}
                  className="rounded-xl border border-[#EAE6E0] bg-[#F7F5F2] p-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <ProfileAvatar name={c.author} src={c.authorAvatar} size="xs" />
                      <span className="rounded bg-white px-1.5 py-0.5 font-mono text-[10px] font-bold text-[#8E1E24] border border-[#EAE6E0]">
                        S{String(c.slideNumber).padStart(2, "0")}
                      </span>
                      <span className="rounded bg-[#EAE6E0] px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[#5C5752]">
                        v{commentVersion}
                      </span>
                      <span className="truncate text-xs font-bold text-[#141414]">{c.author}</span>
                      {c.authorRole ? (
                        <span className="hidden rounded-full bg-white px-2 py-0.5 text-[9.5px] font-medium text-[#5C5752] border border-[#EAE6E0] sm:inline-block">
                          {c.authorRole}
                        </span>
                      ) : null}
                      <span className="text-[10px] text-[#5C5752]">
                        {formatTimeWib(c.createdAt)}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        void onToggleComment(
                          c.id,
                          c.status === "terbuka" ? "selesai" : "terbuka",
                        )
                      }
                      className={`rounded-full px-2.5 py-0.5 text-[10px] font-semibold cursor-pointer ${
                        c.status === "selesai"
                          ? "bg-[#ECF4EC] text-[#141414]"
                          : "bg-[#FEF6E4] text-[#8B420F]"
                      }`}
                    >
                      {c.status === "selesai" ? "Selesai" : "Tandai Selesai"}
                    </button>
                  </div>
                  <p className="mt-1.5 text-xs leading-relaxed text-[#141414]">{c.text}</p>

                  {c.replies && c.replies.length > 0 ? (
                    <div className="mt-2.5 space-y-2 border-l-2 border-[#D6CFC5] pl-3">
                      {c.replies.map((r) => (
                        <div key={r.id} className="rounded-lg bg-white px-2.5 py-2 border border-[#EAE6E0]">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <ProfileAvatar name={r.author} src={r.authorAvatar} size="xs" />
                            <span className="text-[11px] font-bold text-[#141414]">{r.author}</span>
                            {r.authorRole ? (
                              <span className="rounded-full border border-[#EAE6E0] bg-[#F7F5F2] px-1.5 py-0.5 text-[9px] font-medium text-[#5C5752]">
                                {r.authorRole}
                              </span>
                            ) : null}
                            <span className="text-[10px] text-[#5C5752]">
                              {formatTimeWib(r.createdAt)}
                            </span>
                          </div>
                          <p className="mt-1 text-[11.5px] leading-relaxed text-[#141414]">{r.text}</p>
                        </div>
                      ))}
                    </div>
                  ) : null}

                  <div className="mt-2 flex items-center justify-end">
                    <button
                      type="button"
                      onClick={() => {
                        setReplyOpenId((cur) => (cur === c.id ? null : c.id));
                        setReplyDraft("");
                      }}
                      className="inline-flex cursor-pointer items-center gap-1 rounded-full px-2 py-0.5 text-[10.5px] font-semibold text-[#5C5752] hover:bg-white hover:text-[#141414]"
                    >
                      <Reply className="h-3 w-3" />
                      <span>{replyOpenId === c.id ? "Tutup" : "Balas"}</span>
                    </button>
                  </div>

                  {replyOpenId === c.id ? (
                    <form
                      onSubmit={async (e) => {
                        e.preventDefault();
                        const ok = await onReplyComment(c.id, replyDraft);
                        if (ok) {
                          setReplyDraft("");
                          setReplyOpenId(null);
                        }
                      }}
                      className="mt-2 flex items-center gap-1.5"
                    >
                      <input
                        value={replyDraft}
                        onChange={(e) => setReplyDraft(e.target.value)}
                        placeholder={`Balas ${c.author}...`}
                        className="min-w-0 flex-1 rounded-full border border-[#EAE6E0] bg-white px-3 py-1.5 text-[11px] text-[#141414] focus:border-[#BE2930] focus:outline-none"
                      />
                      <button
                        type="submit"
                        disabled={submitting || replyDraft.trim().length < 2}
                        aria-label="Kirim balasan"
                        className="inline-flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-full bg-[#141414] text-white hover:bg-[#333333] disabled:opacity-40"
                      >
                        <Send className="h-3 w-3" />
                      </button>
                    </form>
                  ) : null}
                </div>
              );
            })
          )}
        </div>
      </div>

      <div className="card-warm p-5">
        <h2 className="text-sm font-bold text-[#141414]">
          Riwayat Versi ({project.versions.length})
        </h2>
        <div className="mt-3 space-y-2">
          {[...project.versions].reverse().map((v) => {
            const isSelected = v.version === activeVersionObj?.version;
            return (
              <button
                key={v.version}
                type="button"
                onClick={() => onSelectVersion(v.version)}
                className={`block w-full rounded-xl border px-3.5 py-2.5 text-left text-xs transition-colors cursor-pointer ${
                  isSelected
                    ? "border-[#BE2930] bg-[#FCECEC]"
                    : "border-[#EAE6E0] bg-[#F7F5F2] hover:bg-white"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-[#141414]">
                    v{v.version} · {v.label}
                  </span>
                  <span className="font-mono text-[10px] text-[#5C5752]">
                    {formatShortDateId(v.createdAt)}
                  </span>
                </div>
                <p className="mt-0.5 text-[11px] text-[#5C5752]">
                  {v.note}
                  {v.media && v.media.length > 0
                    ? ` · ${v.media[0].kind === "video" ? "1 Video Reels" : `${v.media.length} Slide Gambar`}`
                    : ""}
                </p>
              </button>
            );
          })}
        </div>
        <div className="mt-3 flex gap-2">
          <input
            value={versionNote}
            onChange={(e) => onVersionNoteChange(e.target.value)}
            placeholder="Catatan versi revisi baru..."
            className="flex-1 rounded-full border border-[#EAE6E0] bg-[#F7F5F2] px-3.5 py-2 text-xs text-[#141414] focus:border-[#BE2930] focus:bg-white focus:outline-none"
          />
          <button
            type="button"
            disabled={savingVersion}
            onClick={() => void onSaveVersion()}
            className="shrink-0 rounded-full bg-[#141414] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#333333] cursor-pointer"
          >
            Simpan Versi
          </button>
        </div>
      </div>
    </div>
  );
}
