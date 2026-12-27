"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import {
  Bookmark,
  ChevronLeft,
  Download,
  Heart,
  Info,
  Loader2,
  MessageCircle,
  MoreHorizontal,
  Repeat2,
  Send,
  X,
} from "lucide-react";
import { computeIgPostInsight } from "@/lib/ig-insight-estimator";
import { formatIdNumber, formatShortDateId, safeExternalUrl } from "@/lib/format";
import { downloadInsightPng } from "./insight-export";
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
  const [downloading, setDownloading] = useState<"both" | "left" | "right" | null>(null);
  const [downloadMenuOpen, setDownloadMenuOpen] = useState(false);
  const [downloadError, setDownloadError] = useState<string | null>(null);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (!post) return;
    setDownloadMenuOpen(false);
    setDownloadError(null);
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

  // Format angka gaya Instagram Indonesia (pakai koma untuk ribuan: 3,314)
  const fmtIg = (n: number) => Math.round(n).toLocaleString("en-US");
  const fmtPctIg = (n: number) => `${n.toFixed(1).replace(".", ",")}%`;

  // SVG Donut Ring calculation (Instagram: magenta #D900C4 = Pengikut, purple #6C1BFF = Bukan pengikut)
  const size = 212;
  const stroke = 11;
  const r = (size - stroke) / 2;
  const cx = size / 2;
  const cy = size / 2;
  const circ = 2 * Math.PI * r;
  // strokeLinecap="round" adds `stroke` px total to each arc's visual length.
  // Subtract `stroke + visualGap` so arcs have a crisp visible gap and never overlap.
  const visualGap = 10;
  const trimPx = stroke + visualGap;
  const followersArc = Math.max(0, (insight.followersPct / 100) * circ - trimPx);
  const nonFollowersArc = Math.max(0, (insight.nonFollowersPct / 100) * circ - trimPx);
  const followersOffset = -(trimPx / 2);
  const nonFollowersOffset = -((insight.followersPct / 100) * circ + trimPx / 2);

  // Use the same-origin proxy for external IG thumbnails so they never break/CORS-taint in modal or canvas export.
  const safeThumbSrc = thumbSrc.startsWith("http")
    ? `/api/radar/ig-references/media?url=${encodeURIComponent(thumbSrc)}`
    : thumbSrc;

  const handleDownload = async (mode: "both" | "left" | "right") => {
    setDownloading(mode);
    setDownloadMenuOpen(false);
    setDownloadError(null);
    try {
      await downloadInsightPng(insight, mode);
    } catch {
      setDownloadError("Gagal membuat PNG. Coba ulangi.");
    } finally {
      setDownloading(null);
    }
  };

  const renderPanelHeader = () => (
    <div className="flex h-11 shrink-0 items-center justify-between px-2.5">
      <button
        type="button"
        onClick={onClose}
        aria-label="Tutup insight"
        className="inline-flex h-8 w-8 items-center justify-center text-[#141414] hover:opacity-70 cursor-pointer"
      >
        <ChevronLeft className="h-6 w-6 stroke-[2]" />
      </button>
      <h2 className="text-[15px] font-bold tracking-[-0.01em] text-[#141414]">
        {headerTitle}
      </h2>
      {permalink ? (
        <a
          href={permalink}
          target="_blank"
          rel="noopener noreferrer"
          title="Buka postingan asli di Instagram"
          className="inline-flex h-8 w-8 items-center justify-center text-[#141414] hover:opacity-70"
        >
          <MoreHorizontal className="h-5 w-5" />
        </a>
      ) : (
        <span className="h-8 w-8" />
      )}
    </div>
  );

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`${headerTitle} ${post.title}`}
      className="fixed inset-0 z-[120] flex items-center justify-center bg-black/55 p-3 backdrop-blur-[2px] sm:p-5"
      onClick={onClose}
    >
      {/* Floating Download & Close controls outside screenshot panels */}
      <div
        className="fixed top-4 right-4 z-[130] flex items-center gap-2"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="relative flex items-center rounded-full border border-white/20 bg-[#141414]/90 text-white shadow-xl backdrop-blur">
          <button
            type="button"
            disabled={downloading !== null}
            onClick={() => void handleDownload("both")}
            className="inline-flex min-h-[36px] items-center gap-1.5 rounded-l-full px-3.5 py-2 text-xs font-semibold hover:bg-white/10 disabled:opacity-60 cursor-pointer"
          >
            {downloading ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Download className="h-3.5 w-3.5" />
            )}
            <span>{downloading ? "Menyiapkan..." : "Unduh PNG"}</span>
          </button>
          <button
            type="button"
            disabled={downloading !== null}
            onClick={() => setDownloadMenuOpen((v) => !v)}
            aria-label="Opsi unduh panel"
            className="inline-flex min-h-[36px] items-center justify-center rounded-r-full border-l border-white/20 px-2.5 text-[11px] font-semibold hover:bg-white/10 cursor-pointer"
          >
            ▾
          </button>
          {downloadMenuOpen ? (
            <div className="absolute right-0 top-full mt-2 w-48 overflow-hidden rounded-2xl border border-[#EAE6E0] bg-white p-1.5 text-[#141414] shadow-2xl">
              <button
                type="button"
                onClick={() => void handleDownload("both")}
                className="flex w-full items-center justify-between rounded-xl px-3 py-2 text-left text-xs font-semibold hover:bg-[#F7F5F2] cursor-pointer"
              >
                <span>2 Panel Gabung</span>
                <span className="font-mono text-[10px] text-[#5C5752]">PNG</span>
              </button>
              <button
                type="button"
                onClick={() => void handleDownload("left")}
                className="flex w-full items-center justify-between rounded-xl px-3 py-2 text-left text-xs font-medium hover:bg-[#F7F5F2] cursor-pointer"
              >
                <span>Panel Kiri (Ringkasan)</span>
                <span className="font-mono text-[10px] text-[#5C5752]">PNG</span>
              </button>
              <button
                type="button"
                onClick={() => void handleDownload("right")}
                className="flex w-full items-center justify-between rounded-xl px-3 py-2 text-left text-xs font-medium hover:bg-[#F7F5F2] cursor-pointer"
              >
                <span>Panel Kanan (Tayangan)</span>
                <span className="font-mono text-[10px] text-[#5C5752]">PNG</span>
              </button>
            </div>
          ) : null}
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Tutup modal"
          className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-white/20 bg-[#141414]/90 text-white shadow-xl hover:bg-[#BE2930] cursor-pointer"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Scrollable wrapper for two 390x844 mobile frames */}
      <div
        className="max-h-[94vh] max-w-full overflow-y-auto px-1 pt-10 pb-2 sm:pt-4"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex flex-col items-center justify-center gap-4 md:flex-row md:items-start">
          {/* LEFT PANEL: Mobile 390x844 ratio (no status bar) */}
          <div className="flex w-[320px] sm:w-[336px] aspect-[390/844] flex-col overflow-hidden rounded-[6px] border border-[#262626]/20 bg-white text-[#141414] shadow-2xl">
            {renderPanelHeader()}

            {/* Thumbnail + Title + Date */}
            <div className="flex flex-col items-center px-5 pt-2 pb-4">
              <div
                className={`overflow-hidden rounded-xl border border-[#EAEAEA] bg-[#1F1D1A] ${
                  isReel ? "h-[164px] w-[96px]" : "h-[144px] w-[116px]"
                }`}
              >
                {safeThumbSrc ? (
                  <img
                    src={safeThumbSrc}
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
              <p className="mt-3.5 line-clamp-1 max-w-full text-center text-[12px] font-bold text-[#141414]">
                {post.title}
              </p>
              <p className="mt-0.5 text-[10.5px] text-[#737373]">
                {formatShortDateId(post.date)} · @{insight.accountUsername}
              </p>

              {/* 5 Action Icons Row: Like, Comment, Share, Repost, Save */}
              <div className="mt-6 grid w-full grid-cols-5 gap-1 text-center">
                <div className="flex flex-col items-center gap-1.5">
                  <Heart className="h-[18px] w-[18px] fill-[#141414] text-[#141414]" />
                  <span className="text-[11.5px] font-medium tabular-nums text-[#141414]">
                    {fmtIg(insight.likes)}
                  </span>
                </div>
                <div className="flex flex-col items-center gap-1.5">
                  <MessageCircle className="h-[18px] w-[18px] fill-[#141414] text-[#141414]" />
                  <span className="text-[11.5px] font-medium tabular-nums text-[#141414]">
                    {fmtIg(insight.comments)}
                  </span>
                </div>
                <div className="flex flex-col items-center gap-1.5">
                  <Send className="h-[17px] w-[17px] fill-[#141414] text-[#141414]" />
                  <span className="text-[11.5px] font-medium tabular-nums text-[#141414]">
                    {fmtIg(insight.shares)}
                  </span>
                </div>
                <div className="flex flex-col items-center gap-1.5">
                  <Repeat2 className="h-[18px] w-[18px] text-[#141414]" />
                  <span className="text-[11.5px] font-medium tabular-nums text-[#141414]">
                    {fmtIg(insight.reposts)}
                  </span>
                </div>
                <div className="flex flex-col items-center gap-1.5">
                  <Bookmark className="h-[17px] w-[17px] fill-[#141414] text-[#141414]" />
                  <span className="text-[11.5px] font-medium tabular-nums text-[#141414]">
                    {fmtIg(insight.saves)}
                  </span>
                </div>
              </div>
            </div>

            <div className="h-[6px] w-full shrink-0 bg-[#F3F3F3]" />

            {/* Ringkasan Section */}
            <div className="flex flex-1 flex-col px-4 pt-5">
              <div className="flex items-center gap-1.5">
                <h3 className="text-[14.5px] font-bold text-[#141414]">Ringkasan</h3>
                <Info className="h-3.5 w-3.5 text-[#262626]" />
              </div>

              <div className="mt-4 space-y-3.5 text-[12.5px]">
                <div>
                  <div className="flex items-baseline justify-between">
                    <span className="text-[#141414]">Tayangan</span>
                    <span className="font-semibold tabular-nums text-[#141414]">
                      {fmtIg(insight.viewsTotal)}
                    </span>
                  </div>
                  <div className="mt-1 flex items-baseline justify-between text-[10.5px] text-[#737373]">
                    <span>Instagram</span>
                    <span className="tabular-nums">{fmtIg(insight.viewsInstagram)}</span>
                  </div>
                  <div className="mt-0.5 flex items-baseline justify-between text-[10.5px] text-[#737373]">
                    <span>Facebook</span>
                    <span className="tabular-nums">{fmtIg(insight.viewsFacebook)}</span>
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
                    {fmtIg(insight.interactionsTotal)}
                  </span>
                </div>

                <div className="flex items-baseline justify-between">
                  <span className="text-[#141414]">Aktivitas profil</span>
                  <span className="tabular-nums text-[#141414]">
                    {fmtIg(insight.profileActivity)}
                  </span>
                </div>
              </div>

              {/* Bottom "Tayangan" teaser + peeking donut arc */}
              <div className="mt-auto pt-5">
                <div className="-mx-4 h-[6px] bg-[#F3F3F3]" />
                <div className="flex items-center gap-1.5 pt-4">
                  <h3 className="text-[14.5px] font-bold text-[#141414]">Tayangan</h3>
                  <Info className="h-3.5 w-3.5 text-[#262626]" />
                </div>
                <div className="mt-3 flex justify-center overflow-hidden">
                  <div className="h-8 w-44 rounded-t-full border-t-[10px] border-x-[10px] border-[#D900C4]" />
                </div>
              </div>
            </div>
          </div>

          {/* RIGHT PANEL: Mobile 390x844 ratio (no status bar) */}
          <div className="flex w-[320px] sm:w-[336px] aspect-[390/844] flex-col overflow-hidden rounded-[6px] border border-[#262626]/20 bg-white text-[#141414] shadow-2xl">
            {renderPanelHeader()}

            <div className="flex flex-1 flex-col px-4 pt-2 pb-5">
              <div className="flex items-center gap-1.5">
                <h3 className="text-[14.5px] font-bold text-[#141414]">Tayangan</h3>
                <Info className="h-3.5 w-3.5 text-[#262626]" />
              </div>

              {/* Donut Chart: Magenta #D900C4 (Pengikut) clockwise from 12 o'clock, Purple #6C1BFF (Bukan pengikut) */}
              <div className="relative mx-auto my-6 flex items-center justify-center">
                <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-90">
                  <circle
                    cx={cx}
                    cy={cy}
                    r={r}
                    fill="none"
                    stroke="#D900C4"
                    strokeWidth={stroke}
                    strokeLinecap="round"
                    strokeDasharray={`${followersArc} ${circ}`}
                    strokeDashoffset={followersOffset}
                  />
                  <circle
                    cx={cx}
                    cy={cy}
                    r={r}
                    fill="none"
                    stroke="#6C1BFF"
                    strokeWidth={stroke}
                    strokeLinecap="round"
                    strokeDasharray={`${nonFollowersArc} ${circ}`}
                    strokeDashoffset={nonFollowersOffset}
                  />
                </svg>
                <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
                  <span className="text-[11px] font-medium text-[#737373]">Tayangan</span>
                  <span className="mt-0.5 text-[30px] font-bold tracking-tight tabular-nums text-[#141414]">
                    {fmtIg(insight.viewsInstagram)}
                  </span>
                </div>
              </div>

              {/* Followers vs Non-followers legend */}
              <div className="space-y-2.5 border-b border-[#EFEFEF] pb-5 text-[12.5px]">
                <div className="flex items-center justify-between">
                  <span className="inline-flex items-center gap-2 text-[#141414]">
                    <span className="h-2 w-2 rounded-full bg-[#D900C4]" />
                    <span>Pengikut</span>
                  </span>
                  <span className="font-medium tabular-nums text-[#141414]">
                    {fmtPctIg(insight.followersPct)}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="inline-flex items-center gap-2 text-[#141414]">
                    <span className="h-2 w-2 rounded-full bg-[#6C1BFF]" />
                    <span>Bukan pengikut</span>
                  </span>
                  <span className="font-medium tabular-nums text-[#141414]">
                    {fmtPctIg(insight.nonFollowersPct)}
                  </span>
                </div>
              </div>

              {/* Sumber tayangan teratas */}
              <div className="pt-5">
                <h4 className="text-[14px] font-bold text-[#141414]">Sumber tayangan teratas</h4>
                <div className="mt-4 space-y-3.5">
                  {insight.sources.map((src) => (
                    <div key={src.label}>
                      <p className="text-[12px] font-medium text-[#141414]">{src.label}</p>
                      <div className="mt-1.5 flex items-center gap-3">
                        <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-[#EBEBEB]">
                          <div
                            className="h-full rounded-full bg-[#D900C4]"
                            style={{ width: `${Math.min(100, Math.max(4, src.pct))}%` }}
                          />
                        </div>
                        <span className="w-11 text-right text-[12px] font-medium tabular-nums text-[#141414]">
                          {fmtPctIg(src.pct)}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Subtle source note below frames */}
        {downloadError ? (
          <p className="mt-2 text-center text-[11px] font-medium text-[#FFD0D0]">
            {downloadError}
          </p>
        ) : null}
        <p className="mt-3 text-center text-[11px] text-white/80">
          @{insight.accountUsername} · {formatIdNumber(insight.followers)} pengikut · Suka/Komentar
          {typeof post.plays === "number" && post.plays > 0 ? "/Tayangan Reel" : ""} data publik asli;
          distribusi sumber diestimasi benchmark IG 2026.
        </p>
      </div>
    </div>,
    document.body,
  );
}
