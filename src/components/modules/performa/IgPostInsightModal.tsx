"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import {
  Bookmark,
  ChevronLeft,
  ExternalLink,
  Heart,
  Info,
  MessageCircle,
  MoreHorizontal,
  Repeat2,
  Send,
} from "lucide-react";
import { computeIgPostInsight } from "@/lib/ig-insight-estimator";
import { formatIdNumber, formatShortDateId, safeExternalUrl } from "@/lib/format";
import type { ArchivePost } from "@/types/studio";

export function IgPostInsightModal({
  post,
  accountUsername = "surabaya",
  followers = 544151,
  onClose,
}: {
  post: ArchivePost | null;
  accountUsername?: string;
  followers?: number;
  onClose: () => void;
}) {
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (!post) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKey);
    };
  }, [post, onClose]);

  if (!post || !mounted) return null;

  const insight = computeIgPostInsight(post, { accountUsername, followers });
  const isReel = post.mediaType === "reel";
  const headerTitle = isReel ? "Insight reel" : "Insight postingan";
  const permalink = safeExternalUrl(post.permalink);
  const thumbSrc = post.thumb || post.full;

  // SVG Donut Ring calculation (two-tone Instagram purple #6C1BFF -> magenta #D900C4)
  const size = 216;
  const stroke = 12;
  const r = (size - stroke) / 2;
  const cx = size / 2;
  const cy = size / 2;
  const circ = 2 * Math.PI * r;
  const gapPx = 6;
  const followersArc = Math.max(0, (insight.followersPct / 100) * circ - gapPx);
  const nonFollowersArc = Math.max(0, (insight.nonFollowersPct / 100) * circ - gapPx);
  const nonFollowersOffset = -((insight.followersPct / 100) * circ);

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`${headerTitle} ${post.title}`}
      className="fixed inset-0 z-[120] flex items-center justify-center bg-black/55 p-3 backdrop-blur-[2px] sm:p-5"
      onClick={onClose}
    >
      <div
        className="relative max-h-[94vh] w-full max-w-[820px] overflow-y-auto rounded-2xl bg-[#F5F5F5] p-3 shadow-2xl sm:p-4"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Two-panel Instagram Insights Grid (No phone status bar) */}
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {/* LEFT PANEL: Post Header + 5 Actions + Ringkasan */}
          <div className="flex flex-col rounded-xl border border-[#E5E5E5] bg-white text-[#141414]">
            {/* Top App Bar */}
            <div className="flex items-center justify-between px-4 py-3">
              <button
                type="button"
                onClick={onClose}
                aria-label="Tutup insight"
                className="inline-flex h-8 w-8 items-center justify-center rounded-full text-[#141414] hover:bg-[#F5F5F5] cursor-pointer"
              >
                <ChevronLeft className="h-5 w-5" />
              </button>
              <h2 className="text-[15px] font-bold tracking-tight text-[#141414]">
                {headerTitle}
              </h2>
              {permalink ? (
                <a
                  href={permalink}
                  target="_blank"
                  rel="noopener noreferrer"
                  title="Buka postingan asli di Instagram"
                  className="inline-flex h-8 w-8 items-center justify-center rounded-full text-[#141414] hover:bg-[#F5F5F5]"
                >
                  <MoreHorizontal className="h-5 w-5" />
                </a>
              ) : (
                <span className="h-8 w-8" />
              )}
            </div>

            {/* Thumbnail + Title + Date */}
            <div className="flex flex-col items-center px-5 pt-1 pb-4">
              <div
                className={`overflow-hidden rounded-xl border border-[#EAEAEA] bg-[#1F1D1A] shadow-sm ${
                  isReel ? "h-[146px] w-[86px]" : "h-[126px] w-[104px]"
                }`}
              >
                {thumbSrc ? (
                  <img
                    src={thumbSrc}
                    alt={post.title}
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <div className="flex h-full w-full items-center justify-center p-2">
                    <img
                      src="/assets/logos/09_monogram_B_white.svg"
                      alt=""
                      className="h-7 w-7 opacity-70"
                    />
                  </div>
                )}
              </div>
              <p className="mt-3 line-clamp-1 max-w-full text-center text-[13px] font-semibold text-[#141414]">
                {post.title}
              </p>
              <p className="mt-0.5 text-[11px] text-[#737373]">
                {formatShortDateId(post.date)} · @{insight.accountUsername}
              </p>

              {/* 5 Action Icons Row: Like, Comment, Share, Repost, Save */}
              <div className="mt-5 grid w-full grid-cols-5 gap-1 text-center">
                <div className="flex flex-col items-center gap-1.5">
                  <Heart className="h-[19px] w-[19px] fill-[#141414] text-[#141414]" />
                  <span className="text-[12px] font-medium tabular-nums text-[#141414]">
                    {formatIdNumber(insight.likes)}
                  </span>
                </div>
                <div className="flex flex-col items-center gap-1.5">
                  <MessageCircle className="h-[19px] w-[19px] fill-[#141414] text-[#141414]" />
                  <span className="text-[12px] font-medium tabular-nums text-[#141414]">
                    {formatIdNumber(insight.comments)}
                  </span>
                </div>
                <div className="flex flex-col items-center gap-1.5">
                  <Send className="h-[18px] w-[18px] text-[#141414]" />
                  <span className="text-[12px] font-medium tabular-nums text-[#141414]">
                    {formatIdNumber(insight.shares)}
                  </span>
                </div>
                <div className="flex flex-col items-center gap-1.5">
                  <Repeat2 className="h-[19px] w-[19px] text-[#141414]" />
                  <span className="text-[12px] font-medium tabular-nums text-[#141414]">
                    {formatIdNumber(insight.reposts)}
                  </span>
                </div>
                <div className="flex flex-col items-center gap-1.5">
                  <Bookmark className="h-[18px] w-[18px] fill-[#141414] text-[#141414]" />
                  <span className="text-[12px] font-medium tabular-nums text-[#141414]">
                    {formatIdNumber(insight.saves)}
                  </span>
                </div>
              </div>
            </div>

            <div className="h-[6px] w-full bg-[#F5F5F5]" />

            {/* Ringkasan Section */}
            <div className="flex-1 px-4 py-4">
              <div className="flex items-center gap-1.5">
                <h3 className="text-[15px] font-bold text-[#141414]">Ringkasan</h3>
                <Info className="h-3.5 w-3.5 text-[#737373]" />
              </div>

              <div className="mt-4 space-y-3.5 text-[13px]">
                <div>
                  <div className="flex items-baseline justify-between">
                    <span className="font-normal text-[#141414]">Tayangan</span>
                    <span className="font-semibold tabular-nums text-[#141414]">
                      {formatIdNumber(insight.viewsTotal)}
                    </span>
                  </div>
                  <div className="mt-1 flex items-baseline justify-between text-[11px] text-[#737373]">
                    <span>Instagram</span>
                    <span className="tabular-nums">{formatIdNumber(insight.viewsInstagram)}</span>
                  </div>
                  <div className="mt-0.5 flex items-baseline justify-between text-[11px] text-[#737373]">
                    <span>Facebook</span>
                    <span className="tabular-nums">{formatIdNumber(insight.viewsFacebook)}</span>
                  </div>
                </div>

                {isReel ? (
                  <div className="flex items-baseline justify-between">
                    <span className="text-[#141414]">Waktu nonton</span>
                    <span className="tabular-nums text-[#141414]">{insight.watchTimeLabel}</span>
                  </div>
                ) : null}

                <div className="flex items-baseline justify-between">
                  <span className="text-[#141414]">Interaksi</span>
                  <span className="tabular-nums text-[#141414]">
                    {formatIdNumber(insight.interactionsTotal)}
                  </span>
                </div>

                <div className="flex items-baseline justify-between">
                  <span className="text-[#141414]">Aktivitas profil</span>
                  <span className="tabular-nums text-[#141414]">
                    {formatIdNumber(insight.profileActivity)}
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* RIGHT PANEL: Tayangan Donut + Pengikut/Bukan + Sumber Tayangan Teratas */}
          <div className="flex flex-col rounded-xl border border-[#E5E5E5] bg-white text-[#141414]">
            {/* Top App Bar */}
            <div className="flex items-center justify-between px-4 py-3">
              <button
                type="button"
                onClick={onClose}
                aria-label="Tutup insight"
                className="inline-flex h-8 w-8 items-center justify-center rounded-full text-[#141414] hover:bg-[#F5F5F5] cursor-pointer"
              >
                <ChevronLeft className="h-5 w-5" />
              </button>
              <h2 className="text-[15px] font-bold tracking-tight text-[#141414]">
                {headerTitle}
              </h2>
              {permalink ? (
                <a
                  href={permalink}
                  target="_blank"
                  rel="noopener noreferrer"
                  title="Buka di Instagram"
                  className="inline-flex h-8 w-8 items-center justify-center rounded-full text-[#141414] hover:bg-[#F5F5F5]"
                >
                  <ExternalLink className="h-4 w-4" />
                </a>
              ) : (
                <span className="h-8 w-8" />
              )}
            </div>

            <div className="flex flex-1 flex-col px-4 pb-5">
              <div className="flex items-center gap-1.5">
                <h3 className="text-[15px] font-bold text-[#141414]">Tayangan</h3>
                <Info className="h-3.5 w-3.5 text-[#737373]" />
              </div>

              {/* Donut Chart */}
              <div className="relative mx-auto my-5 flex items-center justify-center">
                <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-90">
                  {/* Pengikut arc (Purple-Violet) */}
                  <circle
                    cx={cx}
                    cy={cy}
                    r={r}
                    fill="none"
                    stroke="#6C1BFF"
                    strokeWidth={stroke}
                    strokeLinecap="round"
                    strokeDasharray={`${followersArc} ${circ}`}
                    strokeDashoffset={0}
                  />
                  {/* Bukan pengikut arc (Magenta-Pink) */}
                  <circle
                    cx={cx}
                    cy={cy}
                    r={r}
                    fill="none"
                    stroke="#D900C4"
                    strokeWidth={stroke}
                    strokeLinecap="round"
                    strokeDasharray={`${nonFollowersArc} ${circ}`}
                    strokeDashoffset={nonFollowersOffset}
                  />
                </svg>
                <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
                  <span className="text-[11px] font-medium text-[#737373]">Tayangan</span>
                  <span className="mt-0.5 text-[28px] font-bold tracking-tight tabular-nums text-[#141414]">
                    {formatIdNumber(insight.viewsInstagram)}
                  </span>
                </div>
              </div>

              {/* Followers vs Non-followers legend */}
              <div className="space-y-2 border-b border-[#EFEFEF] pb-4 text-[13px]">
                <div className="flex items-center justify-between">
                  <span className="inline-flex items-center gap-2 text-[#141414]">
                    <span className="h-2 w-2 rounded-full bg-[#D900C4]" />
                    <span>Pengikut</span>
                  </span>
                  <span className="font-medium tabular-nums text-[#141414]">
                    {insight.followersPct.toFixed(1).replace(".", ",")}%
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="inline-flex items-center gap-2 text-[#141414]">
                    <span className="h-2 w-2 rounded-full bg-[#6C1BFF]" />
                    <span>Bukan pengikut</span>
                  </span>
                  <span className="font-medium tabular-nums text-[#141414]">
                    {insight.nonFollowersPct.toFixed(1).replace(".", ",")}%
                  </span>
                </div>
              </div>

              {/* Sumber tayangan teratas */}
              <div className="pt-4">
                <h4 className="text-[14px] font-bold text-[#141414]">Sumber tayangan teratas</h4>
                <div className="mt-3.5 space-y-3">
                  {insight.sources.map((src) => (
                    <div key={src.label}>
                      <p className="text-[12px] font-medium text-[#141414]">{src.label}</p>
                      <div className="mt-1 flex items-center gap-3">
                        <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-[#EDEDED]">
                          <div
                            className="h-full rounded-full bg-[#D900C4]"
                            style={{ width: `${Math.min(100, Math.max(4, src.pct))}%` }}
                          />
                        </div>
                        <span className="w-11 text-right text-[12px] font-medium tabular-nums text-[#141414]">
                          {src.pct.toFixed(1).replace(".", ",")}%
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Subtle benchmark footer note */}
        <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 px-1 text-[11px] text-[#5C5752]">
          <span>
            @{insight.accountUsername} · {formatIdNumber(insight.followers)} pengikut · Suka/Komentar
            {typeof post.plays === "number" && post.plays > 0 ? "/Tayangan Reel" : ""} data publik asli;
            distribusi sumber diestimasi dari benchmark IG 2026.
          </span>
          <button
            type="button"
            onClick={onClose}
            className="font-semibold text-[#141414] hover:underline cursor-pointer"
          >
            Tutup
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
