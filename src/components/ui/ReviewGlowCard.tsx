"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Check, Copy, ExternalLink, Film, MoreVertical } from "lucide-react";
import { AvatarStack } from "@/components/ui/CopyButton";
import { formatShortDateId } from "@/lib/format";
import type { ReviewProject } from "@/types/studio";

export function getReviewDueCountdown(
  dueDate: string,
  status: ReviewProject["status"],
): { label: string; cls: string } {
  if (status === "acc") {
    return { label: "Sudah ACC", cls: "bg-[#6DA06F]/16 text-[#1E4D2B]" };
  }
  if (!dueDate) {
    return { label: "Tanpa tenggat", cls: "bg-[#F7F5F2] text-[#4D4843]" };
  }
  const target = new Date(dueDate.length === 10 ? `${dueDate}T23:59:59+07:00` : dueDate);
  if (Number.isNaN(target.getTime())) {
    return { label: formatShortDateId(dueDate), cls: "bg-[#F7F5F2] text-[#4D4843]" };
  }
  const diffDays = Math.ceil((target.getTime() - Date.now()) / (1000 * 60 * 60 * 24));
  if (diffDays < 0) {
    return { label: `Lewat ${Math.abs(diffDays)} hari`, cls: "bg-[#BE2930]/14 text-[#8E1E24]" };
  }
  if (diffDays === 0) {
    return { label: "Hari ini", cls: "bg-[#EF844F]/20 text-[#8B420F]" };
  }
  if (diffDays === 1) {
    return { label: "Besok", cls: "bg-[#F6BA42]/28 text-[#6D4700]" };
  }
  return { label: `${diffDays} hari lagi`, cls: "bg-[#F7F5F2] text-[#141414]" };
}

const STATUS_STYLE: Record<
  ReviewProject["status"],
  {
    glow: string;
    border: string;
    bar: string;
    barTrack: string;
    badge: string;
    label: string;
  }
> = {
  acc: {
    glow: "radial-gradient(120% 90% at 100% 0%, rgba(109, 160, 111, 0.22) 0%, rgba(182, 233, 210, 0.14) 36%, rgba(255, 255, 255, 0) 70%)",
    border: "border-[#6DA06F]/35 hover:border-[#6DA06F]/65",
    bar: "#6DA06F",
    barTrack: "#E6F1E6",
    badge: "bg-[#ECF4EC] text-[#1E4D2B]",
    label: "ACC",
  },
  menunggu: {
    glow: "radial-gradient(120% 90% at 100% 0%, rgba(246, 186, 66, 0.26) 0%, rgba(254, 246, 228, 0.2) 38%, rgba(255, 255, 255, 0) 72%)",
    border: "border-[#F6BA42]/45 hover:border-[#F6BA42]/80",
    bar: "#F6BA42",
    barTrack: "#F7EFE0",
    badge: "bg-[#FEF6E4] text-[#8B420F]",
    label: "Menunggu ACC",
  },
  revisi: {
    glow: "radial-gradient(120% 90% at 100% 0%, rgba(239, 132, 79, 0.24) 0%, rgba(190, 41, 48, 0.08) 40%, rgba(255, 255, 255, 0) 72%)",
    border: "border-[#EF844F]/45 hover:border-[#BE2930]/65",
    bar: "#BE2930",
    barTrack: "#F6E9E6",
    badge: "bg-[#FDEFE8] text-[#8E1E24]",
    label: "Perlu Revisi",
  },
};

export function ReviewGlowCard({
  project,
  compact = false,
  profiles,
}: {
  project: ReviewProject;
  compact?: boolean;
  profiles?: Array<{ name: string; avatarUrl?: string }>;
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const [imgBroken, setImgBroken] = useState(false);
  const [mounted, setMounted] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (!menuOpen) return;
    const onDown = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMenuOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    window.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      window.removeEventListener("keydown", onKey);
    };
  }, [menuOpen]);

  const tone = STATUS_STYLE[project.status];
  const due = mounted
    ? getReviewDueCountdown(project.dueDate, project.status)
    : project.status === "acc"
      ? { label: "Sudah ACC", cls: "bg-[#6DA06F]/16 text-[#1E4D2B]" }
      : { label: formatShortDateId(project.dueDate) || "Tanpa tenggat", cls: "bg-[#F7F5F2] text-[#4D4843]" };
  const openCount = project.comments.filter((c) => c.status === "terbuka").length;
  const latestMedia = project.versions?.[project.versions.length - 1]?.media;
  const thumb = latestMedia?.[0];
  const score = Math.max(0, Math.min(100, Math.round(project.score)));

  const handleCopyLink = async () => {
    const url = `${window.location.origin}/review/${project.id}`;
    try {
      await navigator.clipboard.writeText(url);
    } catch {
      const ta = document.createElement("textarea");
      ta.value = url;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand("copy");
      document.body.removeChild(ta);
    }
    setCopied(true);
    window.setTimeout(() => {
      setCopied(false);
      setMenuOpen(false);
    }, 900);
  };

  return (
    <article
      className={`review-card-glow relative flex flex-col justify-between overflow-visible rounded-[22px] border bg-white ${tone.border} ${
        compact ? "p-4" : "p-5"
      }`}
      style={{ backgroundImage: tone.glow }}
    >
      <div>
        {/* Top Row: Due date + Quick Menu */}
        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2">
            <span className="truncate text-[11.5px] font-medium text-[#5C5752]">
              {formatShortDateId(project.dueDate)}
            </span>
            <span className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold ${tone.badge}`}>
              {tone.label}
            </span>
          </div>

          <div ref={menuRef} className="relative shrink-0">
            <button
              type="button"
              onClick={() => setMenuOpen((v) => !v)}
              aria-label={`Aksi untuk ${project.title}`}
              aria-expanded={menuOpen}
              className="ai-btn-press inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-full text-[#5C5752] hover:bg-[#141414]/6 hover:text-[#141414]"
            >
              <MoreVertical className="h-3.5 w-3.5" />
            </button>

            {menuOpen ? (
              <div
                role="menu"
                className="ai-popover-up-right absolute right-0 top-8 z-30 w-44 rounded-2xl border border-[#EAE6E0] bg-white p-1.5 shadow-[0_16px_38px_-12px_rgba(20,20,20,0.22)]"
              >
                <Link
                  href={`/review/${project.id}`}
                  role="menuitem"
                  onClick={() => setMenuOpen(false)}
                  className="ai-btn-press flex w-full items-center gap-2 rounded-xl px-2.5 py-2 text-xs font-medium text-[#141414] hover:bg-[#F7F5F2]"
                >
                  <ExternalLink className="h-3.5 w-3.5 text-[#5C5752]" />
                  <span>Buka Proyek</span>
                </Link>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => void handleCopyLink()}
                  className="ai-btn-press flex w-full cursor-pointer items-center gap-2 rounded-xl px-2.5 py-2 text-left text-xs font-medium text-[#141414] hover:bg-[#F7F5F2]"
                >
                  {copied ? (
                    <Check className="h-3.5 w-3.5 text-[#6DA06F]" />
                  ) : (
                    <Copy className="h-3.5 w-3.5 text-[#5C5752]" />
                  )}
                  <span>{copied ? "Tautan tersalin" : "Salin Tautan"}</span>
                </button>
              </div>
            ) : null}
          </div>
        </div>

        {/* Center Title + Subtitle */}
        <Link href={`/review/${project.id}`} className="group mt-3.5 block">
          <div className="flex items-start gap-3">
            {thumb?.kind === "image" && !imgBroken ? (
              <img
                src={thumb.url}
                alt={project.title}
                onError={() => setImgBroken(true)}
                className="h-10 w-10 shrink-0 rounded-xl border border-[#EAE6E0] object-cover"
              />
            ) : thumb?.kind === "video" ? (
              <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#141414] text-white">
                <Film className="h-4 w-4 text-[#F6BA42]" />
              </span>
            ) : (
              <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#EAE6E0] bg-white font-mono text-[11px] font-bold text-[#BE2930]">
                {project.code}
              </span>
            )}
            <div className="min-w-0 flex-1">
              <h3 className="line-clamp-2 text-[15.5px] font-bold leading-snug text-[#141414] transition-colors group-hover:text-[#BE2930]">
                {project.title}
              </h3>
              <p className="mt-1 truncate text-[11.5px] font-medium text-[#5C5752]">
                {project.opd} · {project.formatLabel} · v{project.currentVersion}
              </p>
            </div>
          </div>
        </Link>

        {/* Progress Bar */}
        <div className="mt-4">
          <div className="mb-1.5 flex items-center justify-between text-[11px]">
            <span className="font-semibold text-[#4D4843]">
              Kepatuhan Visual
              {openCount > 0 ? (
                <span className="font-normal text-[#7D776F]"> · {openCount} catatan</span>
              ) : null}
            </span>
            <span className="font-mono font-bold text-[#141414] tabular-nums">{score}%</span>
          </div>
          <div
            className="h-1.5 w-full overflow-hidden rounded-full"
            style={{ backgroundColor: tone.barTrack }}
          >
            <div
              className="review-card-bar h-full rounded-full"
              style={{
                width: `${score}%`,
                backgroundColor: tone.bar,
              }}
            />
          </div>
        </div>
      </div>

      {/* Footer: Avatars Left · Countdown Pill Right */}
      <div className="mt-4 flex items-center justify-between gap-2.5 border-t border-[#141414]/8 pt-3.5">
        <AvatarStack initials={project.collaborators} profiles={profiles} />
        <Link
          href={`/review/${project.id}`}
          className={`ai-btn-press inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full px-3 py-1 text-[11px] font-semibold ${due.cls}`}
        >
          <span>{due.label}</span>
        </Link>
      </div>
    </article>
  );
}
