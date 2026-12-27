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

  // SVG Donut Ring calculation iPhone SE style (194px circle, 8px stroke matching Gambar 12/13)
  const size = 194;
  const stroke = 8;
  const r = (size - stroke) / 2;
  const cx = size / 2;
  const cy = size / 2;
  const circ = 2 * Math.PI * r;
  // gap between arcs
  const visualGap = 6;
  const trimPx = stroke + visualGap;
  const followersArc = Math.max(0, (insight.followersPct / 100) * circ - trimPx);
  const nonFollowersArc = Math.max(0, (insight.nonFollowersPct / 100) * circ - trimPx);
  const followersOffset = -(trimPx / 2);
  const nonFollowersOffset = -((insight.followersPct / 100) * circ + trimPx / 2);

  // Safe proxy for external thumbnail to avoid CORS issues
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

  // iOS Status Bar: 10.06 / 10.07, Location arrow, Cellular 4-bars, WiFi, Battery 84% / 30%
  const renderIosStatusBar = (time = "10.06") => (
    <div className="flex h-5 shrink-0 items-center justify-between px-3 pt-1 text-[#141414]">
      {/* Time + Location Icon */}
      <div className="flex items-center gap-1 font-mono text-[10px] font-bold tracking-tight">
        <span>{time}</span>
        <svg viewBox="0 0 24 24" className="h-2.5 w-2.5 fill-[#141414]">
          <path d="M3 11l19-9-9 19-2-8-8-2z" />
        </svg>
      </div>
      {/* Cellular + WiFi + Battery */}
      <div className="flex items-center gap-1.5">
        {/* 4 Cell signal bars */}
        <div className="flex items-end gap-[1.5px] h-2.5">
          <span className="w-[2px] h-[3px] rounded-xs bg-[#141414]" />
          <span className="w-[2px] h-[5px] rounded-xs bg-[#141414]" />
          <span className="w-[2px] h-[7px] rounded-xs bg-[#141414]" />
          <span className="w-[2px] h-[9px] rounded-xs bg-[#141414]" />
        </div>
        {/* WiFi */}
        <svg viewBox="0 0 24 24" className="h-3 w-3 stroke-[#141414] stroke-[2.2] fill-none">
          <path d="M5 12.55a11 11 0 0 1 14.08 0" strokeLinecap="round" />
          <path d="M8.53 16.11a6 6 0 0 1 6.95 0" strokeLinecap="round" />
          <line x1="12" y1="20" x2="12.01" y2="20" strokeLinecap="round" strokeWidth="2.8" />
        </svg>
        {/* Battery with percentage */}
        <div className="relative flex items-center">
          <div className="flex h-[11px] w-[20px] items-center justify-center rounded-[3px] border border-[#141414] p-[1px]">
            <div className="h-full w-full rounded-[1.5px] bg-[#141414] text-[7.5px] font-bold text-white flex items-center justify-center">
              84
            </div>
          </div>
          <div className="h-[4px] w-[1px] rounded-r-xs bg-[#141414]" />
        </div>
      </div>
    </div>
  );

  const renderPanelHeader = () => (
    <div className="flex h-9 shrink-0 items-center justify-between px-2">
      <button
        type="button"
        onClick={onClose}
        aria-label="Tutup insight"
        className="inline-flex h-7 w-7 items-center justify-center text-[#141414] hover:opacity-70 cursor-pointer"
      >
        <ChevronLeft className="h-5 w-5 stroke-[2.2]" />
      </button>
      <h2 className="text-[13px] font-bold tracking-tight text-[#141414]">
        {headerTitle}
      </h2>
      {permalink ? (
        <a
          href={permalink}
          target="_blank"
          rel="noopener noreferrer"
          title="Buka postingan asli di Instagram"
          className="inline-flex h-7 w-7 items-center justify-center text-[#141414] hover:opacity-70"
        >
          <MoreHorizontal className="h-4 w-4" />
        </a>
      ) : (
        <span className="h-7 w-7" />
      )}
    </div>
  );

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`${headerTitle} ${post.title}`}
      className="fixed inset-0 z-[120] flex items-center justify-center bg-black/60 p-2 sm:p-4 backdrop-blur-[2px]"
      onClick={onClose}
    >
      {/* Scrollable container holding panels + adjacent download button */}
      <div
        className="max-h-[96vh] max-w-full overflow-y-auto px-1 py-2"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex flex-col items-center justify-center gap-3 lg:flex-row lg:items-start">
          {/* 2 PANELS CONTAINER (iPhone SE / 375x667 Aspect) */}
          <div className="flex flex-col items-center justify-center gap-3.5 sm:flex-row sm:items-start">
            {/* LEFT PANEL: Mobile Frame (iPhone SE 320x568 - 375x667 style) */}
            <div className="flex w-[304px] sm:w-[320px] aspect-[375/667] flex-col overflow-hidden rounded-[8px] border border-[#D0D0D0] bg-white text-[#141414] shadow-2xl">
              {renderIosStatusBar("10.06")}
              {renderPanelHeader()}

              {/* Thumbnail + Title + Date */}
              <div className="flex flex-col items-center px-4 pt-1 pb-2.5">
                <div
                  className={`overflow-hidden rounded-lg border border-[#E8E8E8] bg-[#1F1D1A] ${
                    isReel ? "h-[118px] w-[70px]" : "h-[105px] w-[88px]"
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
                        className="h-6 w-6 opacity-70"
                      />
                    </div>
                  )}
                </div>
                <p className="mt-2 line-clamp-1 max-w-full text-center text-[10.5px] font-bold text-[#141414]">
                  {post.title}
                </p>
                <p className="mt-0.5 text-[9px] text-[#737373]">
                  {formatShortDateId(post.date)} · @{insight.accountUsername}
                </p>

                {/* 5 Action Icons Row: Like, Comment, Share, Repost, Save */}
                <div className="mt-3.5 grid w-full grid-cols-5 gap-0.5 text-center">
                  <div className="flex flex-col items-center gap-1">
                    <Heart className="h-[15px] w-[15px] fill-[#141414] text-[#141414]" />
                    <span className="text-[10px] font-medium tabular-nums text-[#141414]">
                      {fmtIg(insight.likes)}
                    </span>
                  </div>
                  <div className="flex flex-col items-center gap-1">
                    <MessageCircle className="h-[15px] w-[15px] fill-[#141414] text-[#141414]" />
                    <span className="text-[10px] font-medium tabular-nums text-[#141414]">
                      {fmtIg(insight.comments)}
                    </span>
                  </div>
                  <div className="flex flex-col items-center gap-1">
                    <Send className="h-[14px] w-[14px] fill-[#141414] text-[#141414]" />
                    <span className="text-[10px] font-medium tabular-nums text-[#141414]">
                      {fmtIg(insight.shares)}
                    </span>
                  </div>
                  <div className="flex flex-col items-center gap-1">
                    <Repeat2 className="h-[15px] w-[15px] text-[#141414]" />
                    <span className="text-[10px] font-medium tabular-nums text-[#141414]">
                      {fmtIg(insight.reposts)}
                    </span>
                  </div>
                  <div className="flex flex-col items-center gap-1">
                    <Bookmark className="h-[14px] w-[14px] fill-[#141414] text-[#141414]" />
                    <span className="text-[10px] font-medium tabular-nums text-[#141414]">
                      {fmtIg(insight.saves)}
                    </span>
                  </div>
                </div>
              </div>

              {/* Ringkasan Section */}
              <div className="flex flex-1 flex-col px-3.5 pt-2">
                <div className="flex items-center gap-1">
                  <h3 className="text-[12px] font-bold text-[#141414]">Ringkasan</h3>
                  <Info className="h-3 w-3 text-[#262626]" />
                </div>

                <div className="mt-2.5 space-y-2 text-[10.5px]">
                  <div>
                    <div className="flex items-baseline justify-between">
                      <span className="text-[#141414]">Tayangan</span>
                      <span className="font-semibold tabular-nums text-[#141414]">
                        {fmtIg(insight.viewsTotal)}
                      </span>
                    </div>
                    <div className="mt-0.5 flex items-baseline justify-between text-[8.5px] text-[#737373]">
                      <span>Instagram</span>
                      <span className="tabular-nums">{fmtIg(insight.viewsInstagram)}</span>
                    </div>
                    <div className="flex items-baseline justify-between text-[8.5px] text-[#737373]">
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

                {/* Bottom \"Tayangan\" teaser + peeking donut arc */}
                <div className="mt-auto pt-2">
                  <div className="flex items-center gap-1 pt-1">
                    <h3 className="text-[12px] font-bold text-[#141414]">Tayangan</h3>
                    <Info className="h-3 w-3 text-[#262626]" />
                  </div>
                  <div className="mt-1.5 flex justify-center overflow-hidden">
                    <div className="h-5 w-32 rounded-t-full border-t-[8px] border-x-[8px] border-[#D900C4]" />
                  </div>
                </div>

                {/* Home indicator bar (iPhone bar) */}
                <div className="mt-auto pb-1.5 pt-1 flex justify-center">
                  <div className="h-[3px] w-24 rounded-full bg-[#141414]" />
                </div>
              </div>
            </div>

            {/* RIGHT PANEL: Mobile Frame (iPhone SE 320x568 - 375x667 style) */}
            <div className="flex w-[304px] sm:w-[320px] aspect-[375/667] flex-col overflow-hidden rounded-[8px] border border-[#D0D0D0] bg-white text-[#141414] shadow-2xl">
              {renderIosStatusBar("10.06")}
              {renderPanelHeader()}

              <div className="flex flex-1 flex-col px-3.5 pt-1 pb-2">
                <div className="flex items-center gap-1">
                  <h3 className="text-[12px] font-bold text-[#141414]">Tayangan</h3>
                  <Info className="h-3 w-3 text-[#262626]" />
                </div>

                {/* Donut Chart: Magenta #D900C4 (Pengikut) + Purple #6C1BFF (Bukan pengikut) */}
                <div className="relative mx-auto my-3 flex items-center justify-center">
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
                    <span className="text-[9px] font-medium text-[#737373]">Tayangan</span>
                    <span className="mt-0.5 text-[22px] font-bold tracking-tight tabular-nums text-[#141414]">
                      {fmtIg(insight.viewsInstagram)}
                    </span>
                  </div>
                </div>

                {/* Followers vs Non-followers legend */}
                <div className="space-y-1.5 border-b border-[#F0F0F0] pb-2 text-[10.5px]">
                  <div className="flex items-center justify-between">
                    <span className="inline-flex items-center gap-1.5 text-[#141414]">
                      <span className="h-1.5 w-1.5 rounded-full bg-[#D900C4]" />
                      <span>Pengikut</span>
                    </span>
                    <span className="font-medium tabular-nums text-[#141414]">
                      {fmtPctIg(insight.followersPct)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="inline-flex items-center gap-1.5 text-[#141414]">
                      <span className="h-1.5 w-1.5 rounded-full bg-[#6C1BFF]" />
                      <span>Bukan pengikut</span>
                    </span>
                    <span className="font-medium tabular-nums text-[#141414]">
                      {fmtPctIg(insight.nonFollowersPct)}
                    </span>
                  </div>
                </div>

                {/* Sumber tayangan teratas */}
                <div className="pt-2">
                  <h4 className="text-[11px] font-bold text-[#141414]">Sumber tayangan teratas</h4>
                  <div className="mt-2 space-y-2">
                    {insight.sources.map((src) => (
                      <div key={src.label}>
                        <p className="text-[10px] font-medium text-[#141414]">{src.label}</p>
                        <div className="mt-1 flex items-center gap-2">
                          <div className="h-1 flex-1 overflow-hidden rounded-full bg-[#EBEBEB]">
                            <div
                              className="h-full rounded-full bg-[#D900C4]"
                              style={{ width: `${Math.min(100, Math.max(4, src.pct))}%` }}
                            />
                          </div>
                          <span className="w-9 text-right text-[10px] font-medium tabular-nums text-[#141414]">
                            {fmtPctIg(src.pct)}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Home indicator bar (iPhone bar) */}
                <div className="mt-auto pb-1.5 pt-2 flex justify-center">
                  <div className="h-[3px] w-24 rounded-full bg-[#141414]" />
                </div>
              </div>
            </div>
          </div>

          {/* FLOATING ACTION PILL BESIDE RIGHT PANEL (Sesuai panah merah user) */}
          <div className="flex flex-col items-center gap-2 self-center lg:self-start lg:pt-3">
            <div className="relative flex items-center rounded-full border border-white/30 bg-[#141414]/90 text-white shadow-2xl backdrop-blur">
              <button
                type="button"
                disabled={downloading !== null}
                onClick={() => void handleDownload("both")}
                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-l-full px-3.5 py-1.5 text-xs font-semibold hover:bg-white/10 disabled:opacity-60 cursor-pointer"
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
                <div className="absolute left-0 lg:left-auto lg:right-0 top-full mt-2 w-52 overflow-hidden rounded-2xl border border-[#EAE6E0] bg-white p-1.5 text-[#141414] shadow-2xl z-[140]">
                  <button
                    type="button"
                    onClick={() => void handleDownload("both")}
                    className="flex w-full items-center justify-between rounded-xl px-3 py-2 text-left text-xs font-semibold hover:bg-[#F7F5F2] cursor-pointer"
                  >
                    <span>2 Panel Gabung (SE)</span>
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
              className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-white/30 bg-[#141414]/90 text-white shadow-xl hover:bg-[#BE2930] cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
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
