"use client";

import {
  Bookmark,
  Heart,
  Home,
  MessageCircle,
  Music2,
  PlaySquare,
  Repeat2,
  Search,
  Send,
  Wifi,
} from "lucide-react";
import type { CarouselSlide, SlideFormat } from "@/types/studio";

export function getSlideToneClasses(tone: CarouselSlide["tone"]) {
  switch (tone) {
    case "red":
      return {
        bg: "bg-[#BE2930]",
        text: "text-white",
        sub: "text-white/90",
        badge: "bg-white/15 text-white border-white/25",
        footer: "text-white/80 border-white/20",
        logoSrc: "/assets/logos/06_horizontal_clean_white_transparent.svg",
      };
    case "dark":
      return {
        bg: "bg-[#141414]",
        text: "text-white",
        sub: "text-white/85",
        badge: "bg-[#F6BA42] text-[#141414] border-transparent",
        footer: "text-white/75 border-white/15",
        logoSrc: "/assets/logos/06_horizontal_clean_white_transparent.svg",
      };
    case "mint":
      return {
        bg: "bg-[#B6E9D2]",
        text: "text-[#141414]",
        sub: "text-[#26322C]",
        badge: "bg-white/80 text-[#141414] border-[#141414]/10",
        footer: "text-[#26322C] border-[#141414]/15",
        logoSrc: "/assets/logos/04_horizontal_clean_red_BE2930.svg",
      };
    case "yellow":
      return {
        bg: "bg-[#FEF6E4]",
        text: "text-[#141414]",
        sub: "text-[#5C4520]",
        badge: "bg-[#F6BA42] text-[#141414] border-transparent",
        footer: "text-[#8B420F] border-[#8B420F]/20",
        logoSrc: "/assets/logos/04_horizontal_clean_red_BE2930.svg",
      };
    default:
      return {
        bg: "bg-[#FFFFFF]",
        text: "text-[#141414]",
        sub: "text-[#4D4843]",
        badge: "bg-[#FCECEC] text-[#8E1E24] border-[#BE2930]/20",
        footer: "text-[#5C5752] border-[#EAE6E0]",
        logoSrc: "/assets/logos/04_horizontal_clean_red_BE2930.svg",
      };
  }
}

export function SlideCanvas({
  slide,
  format = "4:5",
  showSafeZone = false,
  showGrid3x3 = false,
  showReelsUi = false,
  compact = false,
  imageUrl,
  textBottomOffsetPx = 0,
}: {
  slide: CarouselSlide;
  format?: SlideFormat;
  showSafeZone?: boolean;
  showGrid3x3?: boolean;
  showReelsUi?: boolean;
  compact?: boolean;
  imageUrl?: string;
  textBottomOffsetPx?: number;
}) {
  const tone = getSlideToneClasses(slide.tone);
  const aspectCls = format === "9:16" ? "aspect-[9/16]" : "aspect-[4/5]";

  // Safe zone percentages exact to GSM specs
  // 4:5 (1080x1350): header 0-135 (10%), safe 135-1215 (80%), footer 1215-1350 (10%)
  // 9:16 (1080x1920): header 0-300 (15.625%), safe 300-1400 (57.3%), footer 1400-1920 (27.1%)
  const headerPct = format === "9:16" ? 15.625 : 10;
  const bottomPct = format === "9:16" ? 27.08 : 10;
  const isLightTone = !imageUrl && (slide.tone === "cream" || slide.tone === "mint" || slide.tone === "yellow");
  const gridBorderCls = isLightTone ? "border-[#141414]/20" : "border-white/30";
  const clampedOffset = Math.max(-24, Math.min(36, textBottomOffsetPx));

  return (
    <div
      className={`relative w-full overflow-hidden rounded-2xl border border-[#EAE6E0] select-none ${aspectCls} ${tone.bg} ${
        compact ? "p-2.5" : "p-5"
      }`}
    >
      {imageUrl ? (
        <>
          <img
            src={imageUrl}
            alt={slide.headline}
            className="absolute inset-0 h-full w-full object-cover"
          />
          <div
            className={
              showReelsUi && format === "9:16" && !compact
                ? "absolute inset-0 bg-[radial-gradient(ellipse_at_center,rgba(0,0,0,0.45)_0%,rgba(0,0,0,0.12)_60%,rgba(0,0,0,0.42)_100%)]"
                : "absolute inset-0 bg-gradient-to-t from-[#141414]/90 via-[#141414]/45 to-[#141414]/35"
            }
          />
        </>
      ) : null}

      {/* Grid 3x3 overlay */}
      {showGrid3x3 && !compact ? (
        <div className="pointer-events-none absolute inset-0 z-10 grid grid-cols-3 grid-rows-3">
          {Array.from({ length: 9 }).map((_, idx) => (
            <div key={idx} className={`border ${gridBorderCls}`} />
          ))}
        </div>
      ) : null}

      {/* Safe-Zone Guide */}
      {showSafeZone && !compact ? (
        <div className="pointer-events-none absolute inset-0 z-30">
          <div
            className="absolute inset-x-0 top-0 border-b border-dashed border-[#BE2930]/80 bg-[#BE2930]/10"
            style={{ height: `${headerPct}%` }}
          >
            {!(showReelsUi && format === "9:16") ? (
              <span className="absolute right-2 top-1 rounded bg-[#141414]/85 px-1.5 py-0.5 font-mono text-[8.5px] text-white">
                {format === "9:16" ? "Header Y:0–300" : "Header Y:0–135"}
              </span>
            ) : (
              <span className="absolute left-2 bottom-1 rounded bg-[#141414]/80 px-1.5 py-0.5 font-mono text-[7.5px] text-white">
                Y:0–300
              </span>
            )}
          </div>
          <div
            className="absolute inset-x-2 border border-dashed border-[#6DA06F]"
            style={{ top: `${headerPct}%`, bottom: `${bottomPct}%` }}
          >
            <span className="absolute right-1.5 top-1 rounded bg-[#6DA06F] px-1.5 py-0.5 font-mono text-[8px] font-semibold text-[#141414]">
              {format === "9:16" ? "Aman Y:300–1400" : "Aman 1080×1080"}
            </span>
          </div>
          <div
            className="absolute inset-x-0 bottom-0 border-t border-dashed border-[#BE2930]/80 bg-[#BE2930]/10"
            style={{ height: `${bottomPct}%` }}
          >
            {!(showReelsUi && format === "9:16") ? (
              <span className="absolute right-2 bottom-1 rounded bg-[#141414]/85 px-1.5 py-0.5 font-mono text-[8.5px] text-white">
                {format === "9:16" ? "UI Y:1400–1920" : "Footer Y:1215–1350"}
              </span>
            ) : (
              <span className="absolute left-2 -top-4 rounded bg-[#141414]/85 px-1.5 py-0.5 font-mono text-[7px] text-white">
                UI Y:1400–1920
              </span>
            )}
          </div>
        </div>
      ) : null}

      {/* Realistic Instagram Reels iOS UI Overlay (matching reference layout) */}
      {showReelsUi && format === "9:16" && !compact ? (
        <div className="pointer-events-none absolute inset-0 z-20 flex flex-col justify-between text-white">
          {/* Top gradient + iOS status bar + faint watermark */}
          <div className="bg-gradient-to-b from-black/45 via-black/15 to-transparent px-3 pt-2.5 pb-6">
            <div className="flex items-center justify-between text-[9.5px] font-semibold tracking-tight opacity-95">
              <span>14.23</span>
              <div className="flex items-center gap-1.5">
                <div className="flex items-end gap-[1.5px]">
                  <span className="h-[4px] w-[2px] rounded-[0.5px] bg-white" />
                  <span className="h-[6px] w-[2px] rounded-[0.5px] bg-white" />
                  <span className="h-[8px] w-[2px] rounded-[0.5px] bg-white" />
                  <span className="h-[9.5px] w-[2px] rounded-[0.5px] bg-white/40" />
                </div>
                <Wifi className="h-[10px] w-[10px] text-white" strokeWidth={2.2} />
                <span className="rounded-[3px] border border-white/80 px-1 text-[7px] font-bold leading-tight">62</span>
              </div>
            </div>
            <p className="mt-1.5 text-right text-[7.5px] font-medium text-white/55 drop-shadow">
              @surabaya
            </p>
          </div>

          {/* Right action column (5 icons: like, comment, repost, share, save) */}
          <div className="absolute right-2.5 bottom-[17%] flex w-9 flex-col items-center gap-3 drop-shadow-[0_1px_3px_rgba(0,0,0,0.85)]">
            {[
              { Icon: Heart, count: "2.110" },
              { Icon: MessageCircle, count: "74" },
              { Icon: Repeat2, count: "74" },
              { Icon: Send, count: "136" },
              { Icon: Bookmark, count: "137" },
            ].map(({ Icon, count }, idx) => (
              <div key={idx} className="flex flex-col items-center gap-0.5">
                <Icon className="h-[19px] w-[19px] text-white" strokeWidth={1.9} />
                <span className="text-[7.5px] font-semibold leading-none text-white tabular-nums">{count}</span>
              </div>
            ))}
          </div>

          {/* Bottom metadata + solid dark IG bottom navigation bar */}
          <div>
            <div className="bg-gradient-to-t from-black/80 via-black/40 to-transparent px-3 pt-10 pb-2.5">
              <div className="flex items-center gap-2 pr-10">
                <div className="h-7 w-7 shrink-0 overflow-hidden rounded-full border border-white/80 bg-white">
                  <img
                    src="/assets/logos/07_monogram_B_red_BE2930.svg"
                    alt=""
                    className="h-full w-full scale-[0.86] object-contain"
                  />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    <span className="truncate text-[9.5px] font-semibold leading-tight drop-shadow">
                      surabaya
                    </span>
                    <span className="shrink-0 rounded-[4px] border border-white/70 bg-white/10 px-1.5 py-[1px] text-[7.5px] font-semibold leading-tight backdrop-blur-[1px]">
                      Follow
                    </span>
                  </div>
                  <div className="mt-0.5 flex items-center gap-1 text-[7.5px] text-white/85 drop-shadow">
                    <Music2 className="h-2.5 w-2.5 shrink-0" />
                    <span className="truncate">Audio asli · @surabaya</span>
                  </div>
                </div>
              </div>
              <p className="mt-1.5 truncate pr-10 text-[8.5px] text-white/95 drop-shadow">
                {slide.headline}
              </p>
            </div>

            {/* Bottom app nav bar (Home, Reels, DM, Search, Profile) + iOS home bar */}
            <div className="bg-[#0B0D0F] px-4 pt-2 pb-1.5">
              <div className="flex items-center justify-between text-white">
                <Home className="h-[17px] w-[17px]" strokeWidth={1.9} />
                <PlaySquare className="h-[17px] w-[17px]" strokeWidth={2.2} />
                <Send className="h-[17px] w-[17px]" strokeWidth={1.9} />
                <Search className="h-[17px] w-[17px]" strokeWidth={1.9} />
                <div className="relative h-[18px] w-[18px] shrink-0">
                  <div className="h-full w-full overflow-hidden rounded-full border border-white/80 bg-white">
                    <img
                      src="/assets/logos/07_monogram_B_red_BE2930.svg"
                      alt=""
                      className="h-full w-full scale-[0.86] object-contain"
                    />
                  </div>
                  <span className="absolute -right-0.5 -bottom-0.5 h-1.5 w-1.5 rounded-full bg-[#BE2930] ring-1 ring-[#0B0D0F]" />
                </div>
              </div>
              <div className="mx-auto mt-2 h-[3px] w-20 rounded-full bg-white/90" />
            </div>
          </div>
        </div>
      ) : null}

      {/* Slide Content */}
      <div
        className={`relative z-10 flex h-full flex-col ${
          !compact && showReelsUi && format === "9:16"
            ? "justify-center items-center text-center pl-4 pr-12"
            : "justify-between"
        } ${
          imageUrl ? "text-white" : tone.text
        }`}
        style={
          !compact && (showSafeZone || (showReelsUi && format === "9:16"))
            ? { paddingTop: `${headerPct}%`, paddingBottom: `${bottomPct}%` }
            : undefined
        }
      >
        {!compact && showReelsUi && format === "9:16" ? (
          <div
            className="max-w-[225px] space-y-1.5"
            style={{
              textShadow: "0 1px 4px rgba(0,0,0,0.92), 0 2px 10px rgba(0,0,0,0.65)",
              ...(clampedOffset !== 0
                ? { transform: `translateY(${clampedOffset}px)` }
                : {}),
            }}
          >
            <p className="text-[11px] font-medium text-white">
              {slide.eyebrow}
            </p>
            <h4 className="slide-headline-font text-[17px] uppercase leading-[1.15] tracking-tight text-white">
              {slide.headline}
            </h4>
            {slide.subheadline ? (
              <p className="mx-auto max-w-[205px] text-[10.5px] leading-snug text-white/95">
                {slide.subheadline}
              </p>
            ) : null}
          </div>
        ) : (
          <>
            <div className="flex items-start justify-between gap-2">
              <span
                className={`inline-flex items-center rounded-full border font-semibold whitespace-nowrap ${
                  compact ? "px-1.5 py-0.5 text-[6px] leading-tight" : "px-2.5 py-1 text-[10px]"
                } ${imageUrl ? "bg-[#BE2930] text-white border-transparent" : tone.badge}`}
              >
                {compact ? `S${String(slide.index).padStart(2, "0")}` : slide.eyebrow}
              </span>
              {!compact && !(showSafeZone && format === "9:16") ? (
                <span className="font-mono text-[10px] font-semibold opacity-80 tabular-nums">
                  {String(slide.index).padStart(2, "0")}
                </span>
              ) : null}
            </div>

            <div
              className={compact ? "space-y-0.5 my-1" : "space-y-2 my-2"}
              style={
                !compact && clampedOffset !== 0
                  ? { transform: `translateY(${Math.max(-20, Math.min(28, clampedOffset))}px)` }
                  : undefined
              }
            >
              <h4
                className={`slide-headline-font leading-[1.08] ${
                  compact
                    ? "text-[7.5px] leading-[1.18]"
                    : format === "9:16"
                      ? "text-[17px] sm:text-[20px]"
                      : "text-[16px] sm:text-[22px]"
                }`}
              >
                {compact ? slide.eyebrow : slide.headline}
              </h4>
              {!compact ? (
                <>
                  <p
                    className={`slide-sub-font text-[10.5px] leading-snug sm:text-[12.5px] ${
                      imageUrl ? "text-white/90" : tone.sub
                    }`}
                  >
                    {slide.subheadline}
                  </p>
                  {slide.body ? (
                    <p
                      className={`line-clamp-3 text-[9.5px] leading-relaxed sm:line-clamp-none sm:text-[11px] ${
                        imageUrl ? "text-white/85" : tone.sub
                      }`}
                    >
                      {slide.body}
                    </p>
                  ) : null}
                </>
              ) : null}
            </div>

            <div
              className={`flex items-center justify-between gap-2 border-t ${
                compact ? "pt-1 justify-center" : "pt-2"
              } ${imageUrl ? "border-white/25 text-white/85" : tone.footer}`}
            >
              <span className={`truncate font-medium ${compact ? "text-[6.5px]" : "text-[9.5px]"}`}>
                {compact ? "@surabaya" : slide.footer}
              </span>
              {!compact ? (
                <img
                  src={imageUrl ? "/assets/logos/06_horizontal_clean_white_transparent.svg" : tone.logoSrc}
                  alt="#BanggaSurabaya"
                  className="h-4 w-auto shrink-0 object-contain"
                />
              ) : null}
            </div>
          </>
        )}
      </div>
    </div>
  );
}

function wrapWords(text: string, maxChars: number, maxLines: number): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const lines: string[] = [];
  let current = "";
  for (const w of words) {
    const candidate = current ? `${current} ${w}` : w;
    if (candidate.length <= maxChars) {
      current = candidate;
    } else {
      if (current) lines.push(current);
      current = w;
      if (lines.length === maxLines - 1) break;
    }
  }
  if (lines.length < maxLines && current) {
    const usedCount = lines.join(" ").split(/\s+/).filter(Boolean).length;
    const remaining = words.slice(usedCount).join(" ");
    lines.push(
      remaining.length > maxChars
        ? `${remaining.slice(0, maxChars - 1).trimEnd()}…`
        : remaining,
    );
  }
  return lines;
}

export interface SlideExportOptions {
  imageUrl?: string;
  textBottomOffsetPx?: number;
}

export function buildSlideSvg(
  slide: CarouselSlide,
  format: SlideFormat = "4:5",
  options: SlideExportOptions = {},
): string {
  const width = 1080;
  const height = format === "9:16" ? 1920 : 1350;
  const safeTop = format === "9:16" ? 300 : 135;
  const safeBottom = format === "9:16" ? 1400 : 1215;
  const hasImage = Boolean(options.imageUrl);
  const offsetY = Math.round(Math.max(-24, Math.min(36, options.textBottomOffsetPx ?? 0)) * (height / 540));
  const bgMap: Record<CarouselSlide["tone"], string> = {
    red: "#BE2930",
    cream: "#FFFFFF",
    mint: "#B6E9D2",
    yellow: "#FEF6E4",
    dark: "#141414",
  };
  const fgMap: Record<CarouselSlide["tone"], string> = {
    red: "#FFFFFF",
    cream: "#141414",
    mint: "#141414",
    yellow: "#141414",
    dark: "#FFFFFF",
  };
  const esc = (s: string) =>
    s
      .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&apos;");

  const bg = bgMap[slide.tone] ?? "#FFFFFF";
  const fg = hasImage ? "#FFFFFF" : (fgMap[slide.tone] ?? "#141414");
  const slideNum = String(slide.index).padStart(2, "0");
  const badgeFill = hasImage ? "#BE2930" : slide.tone === "red" ? "rgba(255,255,255,0.2)" : "#BE2930";
  const headLines = wrapWords(slide.headline, 24, 3);
  const subLines = wrapWords(slide.subheadline, 44, 3);
  const bodyLines = wrapWords(slide.body, 52, 3);
  const headStartY = safeTop + (format === "9:16" ? 210 : 185) + offsetY;
  const subStartY = headStartY + headLines.length * 86 + 34;
  const bodyStartY = subStartY + subLines.length * 52 + 24;

  const tspans = (lines: string[], x: number, dy: number) =>
    lines
      .map((line, i) => `<tspan x="${x}" dy="${i === 0 ? 0 : dy}">${esc(line)}</tspan>`)
      .join("");

  const bgImageLayer = hasImage
    ? `\n  <image href="${esc(options.imageUrl!)}" x="0" y="0" width="${width}" height="${height}" preserveAspectRatio="xMidYMid slice" />
  <defs>
    <linearGradient id="svs-scrim" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#141414" stop-opacity="0.35" />
      <stop offset="55%" stop-color="#141414" stop-opacity="0.45" />
      <stop offset="100%" stop-color="#141414" stop-opacity="0.90" />
    </linearGradient>
  </defs>
  <rect width="${width}" height="${height}" fill="url(#svs-scrim)" />`
    : "";

  const brandFill = hasImage || slide.tone === "red" || slide.tone === "dark" ? "#FFFFFF" : "#BE2930";

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
  <rect width="${width}" height="${height}" fill="${bg}" />${bgImageLayer}
  <rect x="80" y="${safeTop}" width="320" height="54" rx="27" fill="${badgeFill}" />
  <text x="240" y="${safeTop + 36}" text-anchor="middle" font-family="Helvetica Neue, Arial, sans-serif" font-size="24" font-weight="700" fill="#FFFFFF">${esc(slide.eyebrow.slice(0, 28))}</text>
  <text x="${width - 80}" y="${safeTop + 36}" text-anchor="end" font-family="JetBrains Mono, ui-monospace, monospace" font-size="24" font-weight="700" fill="${fg}" opacity="0.82">${slideNum}</text>
  <text x="80" y="${headStartY}" font-family="Helvetica Neue, Arial, sans-serif" font-size="72" font-weight="700" fill="${fg}">${tspans(headLines, 80, 86)}</text>
  <text x="80" y="${subStartY}" font-family="Georgia, serif" font-style="italic" font-size="38" fill="${fg}" opacity="0.88">${tspans(subLines, 80, 52)}</text>
  <text x="80" y="${bodyStartY}" font-family="Helvetica Neue, Arial, sans-serif" font-size="30" fill="${fg}" opacity="0.85">${tspans(bodyLines, 80, 42)}</text>
  <line x1="80" y1="${safeBottom - 76}" x2="${width - 80}" y2="${safeBottom - 76}" stroke="${fg}" stroke-opacity="0.24" stroke-width="2" />
  <text x="80" y="${safeBottom - 26}" font-family="Helvetica Neue, Arial, sans-serif" font-size="26" font-weight="600" fill="${fg}" opacity="0.9">${esc(slide.footer.slice(0, 44))}</text>
  <text x="${width - 80}" y="${safeBottom - 26}" text-anchor="end" font-family="Helvetica Neue, Arial, sans-serif" font-size="24" font-weight="700" fill="${brandFill}">#BanggaSurabaya</text>
</svg>`;
}

async function resolveImageDataUrl(imageUrl: string): Promise<string | undefined> {
  try {
    const abs = imageUrl.startsWith("http") || imageUrl.startsWith("data:")
      ? imageUrl
      : `${window.location.origin}${imageUrl.startsWith("/") ? "" : "/"}${imageUrl}`;
    if (abs.startsWith("data:")) return abs;
    const res = await fetch(abs);
    if (!res.ok) return undefined;
    const blob = await res.blob();
    return await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(typeof reader.result === "string" ? reader.result : "");
      reader.onerror = () => reject(new Error("Gagal membaca gambar"));
      reader.readAsDataURL(blob);
    });
  } catch {
    return undefined;
  }
}

export async function downloadSlideAsPng(
  slide: CarouselSlide,
  format: SlideFormat = "4:5",
  options: SlideExportOptions = {},
) {
  const embeddedImage = options.imageUrl ? await resolveImageDataUrl(options.imageUrl) : undefined;
  const svgStr = buildSlideSvg(slide, format, { ...options, imageUrl: embeddedImage });
  const blob = new Blob([svgStr], { type: "image/svg+xml;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  try {
    const img = new Image();
    const width = 1080;
    const height = format === "9:16" ? 1920 : 1350;
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = () => reject(new Error("Gagal merender PNG"));
      img.src = url;
    });
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Kanvas PNG tidak tersedia.");
    ctx.drawImage(img, 0, 0);
    const link = document.createElement("a");
    link.download = `surabaya-slide-${String(slide.index).padStart(2, "0")}.png`;
    link.href = canvas.toDataURL("image/png");
    link.click();
  } finally {
    URL.revokeObjectURL(url);
  }
}

export async function downloadSlideAsSvg(
  slide: CarouselSlide,
  format: SlideFormat = "4:5",
  options: SlideExportOptions = {},
) {
  const embeddedImage = options.imageUrl ? await resolveImageDataUrl(options.imageUrl) : undefined;
  const svgStr = buildSlideSvg(slide, format, { ...options, imageUrl: embeddedImage || options.imageUrl });
  const blob = new Blob([svgStr], { type: "image/svg+xml;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.download = `surabaya-slide-${String(slide.index).padStart(2, "0")}.svg`;
  link.href = url;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
