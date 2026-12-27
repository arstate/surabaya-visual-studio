import type { IgInsightMetrics } from "@/lib/ig-insight-estimator";
import { formatShortDateId } from "@/lib/format";

// iPhone SE logical viewport: 375 x 667 px
const PANEL_W = 375;
const PANEL_H = 667;
const SCALE = 2; // High-res 750 x 1334 px per panel (1540 x 1334 for both)

const fmtIg = (n: number) => Math.round(n).toLocaleString("en-US");
const fmtPctIg = (n: number) => `${n.toFixed(1).replace(".", ",")}%`;

function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function truncateText(ctx: CanvasRenderingContext2D, text: string, maxW: number): string {
  if (ctx.measureText(text).width <= maxW) return text;
  let out = text;
  while (out.length > 0 && ctx.measureText(`${out}...`).width > maxW) {
    out = out.slice(0, -1);
  }
  return `${out.trimEnd()}...`;
}

async function loadProxyImage(rawUrl: string): Promise<HTMLImageElement | null> {
  if (!rawUrl) return null;
  const src = rawUrl.startsWith("http")
    ? `/api/radar/ig-references/media?url=${encodeURIComponent(rawUrl)}`
    : rawUrl;
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    const timer = setTimeout(() => resolve(null), 5000);
    img.onload = () => {
      clearTimeout(timer);
      resolve(img);
    };
    img.onerror = () => {
      clearTimeout(timer);
      resolve(null);
    };
    img.src = src;
  });
}

function drawIosStatusBar(ctx: CanvasRenderingContext2D, ox: number, timeStr: string) {
  ctx.save();
  const font = '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';

  // 10.06 / 10.07 text
  ctx.fillStyle = "#141414";
  ctx.font = `700 12px ${font}`;
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.fillText(timeStr, ox + 14, 18);

  // Tiny navigation/location arrow next to time
  const ax = ox + 14 + ctx.measureText(timeStr).width + 3;
  ctx.beginPath();
  ctx.moveTo(ax, 15);
  ctx.lineTo(ax + 7, 18);
  ctx.lineTo(ax + 2, 22);
  ctx.lineTo(ax + 2, 19);
  ctx.closePath();
  ctx.fill();

  // Cell signal: 4 bars
  const rx = ox + PANEL_W - 14;
  const cx = rx - 54;
  for (let i = 0; i < 4; i++) {
    const bh = 3.5 + i * 2.3;
    const by = 22 - bh;
    ctx.fillRect(cx + i * 3.5, by, 2.2, bh);
  }

  // WiFi icon
  const wx = rx - 33;
  ctx.lineWidth = 1.6;
  ctx.lineCap = "round";
  ctx.strokeStyle = "#141414";
  ctx.beginPath();
  ctx.arc(wx, 19, 7.5, -Math.PI * 0.75, -Math.PI * 0.25);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(wx, 19, 4.5, -Math.PI * 0.75, -Math.PI * 0.25);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(wx, 18.5, 1, 0, Math.PI * 2);
  ctx.fill();

  // Battery icon + 84 text
  const bx = rx - 18;
  roundRect(ctx, bx, 13, 17, 10, 2.5);
  ctx.strokeStyle = "#141414";
  ctx.lineWidth = 1.1;
  ctx.stroke();
  roundRect(ctx, bx + 1.2, 14.2, 14.6, 7.6, 1.5);
  ctx.fillStyle = "#141414";
  ctx.fill();
  ctx.fillStyle = "#FFFFFF";
  ctx.font = `700 7px ${font}`;
  ctx.textAlign = "center";
  ctx.fillText("84", bx + 8.5, 18);
  // Battery terminal nipple
  ctx.fillStyle = "#141414";
  ctx.fillRect(bx + 17.5, 16, 1.2, 4);

  ctx.restore();
}

function drawTopBar(ctx: CanvasRenderingContext2D, ox: number, title: string) {
  // Back chevron (<) flush left, matching IG mobile header
  ctx.strokeStyle = "#141414";
  ctx.lineWidth = 2.1;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.beginPath();
  ctx.moveTo(ox + 18, 38);
  ctx.lineTo(ox + 12, 44);
  ctx.lineTo(ox + 18, 50);
  ctx.stroke();

  // Centered bold title
  ctx.fillStyle = "#141414";
  ctx.font = '700 15px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(title, ox + PANEL_W / 2, 44);

  // Horizontal three dots (...) flush right
  ctx.fillStyle = "#141414";
  for (const dx of [-5, 0, 5]) {
    ctx.beginPath();
    ctx.arc(ox + PANEL_W - 18 + dx, 44, 1.7, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawInfoCircle(ctx: CanvasRenderingContext2D, cx: number, cy: number) {
  ctx.save();
  ctx.strokeStyle = "#262626";
  ctx.lineWidth = 1.15;
  ctx.beginPath();
  ctx.arc(cx, cy, 5.5, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = "#262626";
  ctx.beginPath();
  ctx.arc(cx, cy - 2.2, 0.8, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillRect(cx - 0.6, cy - 0.4, 1.2, 3.5);
  ctx.restore();
}

function drawActionIcon(
  ctx: CanvasRenderingContext2D,
  kind: "like" | "comment" | "share" | "repost" | "save",
  cx: number,
  cy: number,
) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.fillStyle = "#141414";
  ctx.strokeStyle = "#141414";
  ctx.lineWidth = 1.8;
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  if (kind === "like") {
    ctx.beginPath();
    ctx.moveTo(0, 6.5);
    ctx.bezierCurveTo(-9.5, 0, -8.5, -7.5, -3.8, -7.5);
    ctx.bezierCurveTo(-1.2, -7.5, 0, -5, 0, -5);
    ctx.bezierCurveTo(0, -5, 1.2, -7.5, 3.8, -7.5);
    ctx.bezierCurveTo(8.5, -7.5, 9.5, 0, 0, 6.5);
    ctx.closePath();
    ctx.fill();
  } else if (kind === "comment") {
    ctx.beginPath();
    ctx.arc(0, -0.5, 7, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(-2, 5.2);
    ctx.lineTo(-6, 7.2);
    ctx.lineTo(-4.8, 2.7);
    ctx.closePath();
    ctx.fill();
  } else if (kind === "share") {
    ctx.beginPath();
    ctx.moveTo(-7, -5);
    ctx.lineTo(7, -5);
    ctx.lineTo(-0.8, 6.8);
    ctx.lineTo(-1.8, 0.2);
    ctx.closePath();
    ctx.fill();
  } else if (kind === "repost") {
    ctx.beginPath();
    ctx.arc(0, 0, 5.8, -Math.PI * 0.85, -Math.PI * 0.15);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(0, 0, 5.8, Math.PI * 0.15, Math.PI * 0.85);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(3.6, -4.8);
    ctx.lineTo(6.2, -2.6);
    ctx.lineTo(3.5, -1);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(-3.6, 4.8);
    ctx.lineTo(-6.2, 2.6);
    ctx.lineTo(-3.5, 1);
    ctx.stroke();
  } else {
    ctx.beginPath();
    ctx.moveTo(-5.2, -6.8);
    ctx.lineTo(5.2, -6.8);
    ctx.lineTo(5.2, 6.8);
    ctx.lineTo(0, 2.8);
    ctx.lineTo(-5.2, 6.8);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

function drawLeftPanel(
  ctx: CanvasRenderingContext2D,
  ox: number,
  insight: IgInsightMetrics,
  thumb: HTMLImageElement | null,
) {
  const { post } = insight;
  const isReel = post.mediaType === "reel";
  const font = '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';

  ctx.save();
  ctx.fillStyle = "#FFFFFF";
  ctx.fillRect(ox, 0, PANEL_W, PANEL_H);

  drawIosStatusBar(ctx, ox, "10.06");
  drawTopBar(ctx, ox, isReel ? "Insight reel" : "Insight postingan");

  // Thumbnail
  const tw = isReel ? 84 : 96;
  const th = isReel ? 142 : 118;
  const tx = ox + (PANEL_W - tw) / 2;
  const ty = 66;
  ctx.save();
  roundRect(ctx, tx, ty, tw, th, 10);
  ctx.fillStyle = "#1F1D1A";
  ctx.fill();
  ctx.clip();
  if (thumb) {
    const scale = Math.max(tw / thumb.width, th / thumb.height);
    const dw = thumb.width * scale;
    const dh = thumb.height * scale;
    ctx.drawImage(thumb, tx + (tw - dw) / 2, ty + (th - dh) / 2, dw, dh);
  }
  ctx.restore();
  ctx.strokeStyle = "#E8E8E8";
  ctx.lineWidth = 1;
  roundRect(ctx, tx, ty, tw, th, 10);
  ctx.stroke();

  // Caption + date
  ctx.fillStyle = "#141414";
  ctx.font = `700 12px ${font}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "top";
  ctx.fillText(truncateText(ctx, post.title, PANEL_W - 40), ox + PANEL_W / 2, ty + th + 10);

  ctx.fillStyle = "#737373";
  ctx.font = `400 10px ${font}`;
  ctx.fillText(
    `${formatShortDateId(post.date)} · @${insight.accountUsername}`,
    ox + PANEL_W / 2,
    ty + th + 26,
  );

  // 5 icons row
  const rowY = ty + th + 58;
  const cols: Array<{ kind: "like" | "comment" | "share" | "repost" | "save"; val: number }> = [
    { kind: "like", val: insight.likes },
    { kind: "comment", val: insight.comments },
    { kind: "share", val: insight.shares },
    { kind: "repost", val: insight.reposts },
    { kind: "save", val: insight.saves },
  ];
  const colW = (PANEL_W - 24) / 5;
  cols.forEach((c, i) => {
    const cx = ox + 12 + colW * i + colW / 2;
    drawActionIcon(ctx, c.kind, cx, rowY);
    ctx.fillStyle = "#141414";
    ctx.font = `500 11.5px ${font}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "top";
    ctx.fillText(fmtIg(c.val), cx, rowY + 13);
  });

  // Ringkasan section
  let y = rowY + 44;
  ctx.fillStyle = "#141414";
  ctx.font = `700 14px ${font}`;
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.fillText("Ringkasan", ox + 18, y);
  drawInfoCircle(ctx, ox + 18 + ctx.measureText("Ringkasan").width + 10, y);

  y += 24;
  const drawRow = (label: string, val: string, boldVal = false) => {
    ctx.fillStyle = "#141414";
    ctx.font = `400 12.5px ${font}`;
    ctx.textAlign = "left";
    ctx.fillText(label, ox + 18, y);
    ctx.font = `${boldVal ? "600" : "400"} 12.5px ${font}`;
    ctx.textAlign = "right";
    ctx.fillText(val, ox + PANEL_W - 18, y);
  };
  const drawSubRow = (label: string, val: string) => {
    ctx.fillStyle = "#737373";
    ctx.font = `400 10.5px ${font}`;
    ctx.textAlign = "left";
    ctx.fillText(label, ox + 18, y);
    ctx.textAlign = "right";
    ctx.fillText(val, ox + PANEL_W - 18, y);
  };

  drawRow("Tayangan", fmtIg(insight.viewsTotal), true);
  y += 16;
  drawSubRow("Instagram", fmtIg(insight.viewsInstagram));
  y += 14;
  drawSubRow("Facebook", fmtIg(insight.viewsFacebook));
  y += 26;

  if (isReel) {
    drawRow("Waktu nonton", insight.watchTimeLabel);
    y += 24;
  }
  drawRow("Interaksi", fmtIg(insight.interactionsTotal));
  y += 24;
  drawRow("Aktivitas profil", fmtIg(insight.profileActivity));

  // Bottom Tayangan teaser
  y += 24;
  ctx.fillStyle = "#141414";
  ctx.font = `700 14px ${font}`;
  ctx.textAlign = "left";
  ctx.fillText("Tayangan", ox + 18, y);
  drawInfoCircle(ctx, ox + 18 + ctx.measureText("Tayangan").width + 10, y);

  // Peeking donut arc at bottom
  ctx.save();
  ctx.beginPath();
  ctx.rect(ox, PANEL_H - 44, PANEL_W, 44);
  ctx.clip();
  ctx.strokeStyle = "#D900C4";
  ctx.lineWidth = 8;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.arc(ox + PANEL_W / 2, PANEL_H + 50, 92, Math.PI * 1.15, Math.PI * 1.85);
  ctx.stroke();
  ctx.restore();

  // iOS Home indicator
  ctx.fillStyle = "#141414";
  roundRect(ctx, ox + (PANEL_W - 110) / 2, PANEL_H - 8, 110, 3.5, 2);
  ctx.fill();

  // Panel outline
  ctx.strokeStyle = "#D4D4D4";
  ctx.lineWidth = 1;
  ctx.strokeRect(ox + 0.5, 0.5, PANEL_W - 1, PANEL_H - 1);
  ctx.restore();
}

function drawRightPanel(
  ctx: CanvasRenderingContext2D,
  ox: number,
  insight: IgInsightMetrics,
) {
  const { post } = insight;
  const isReel = post.mediaType === "reel";
  const font = '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';

  ctx.save();
  ctx.fillStyle = "#FFFFFF";
  ctx.fillRect(ox, 0, PANEL_W, PANEL_H);

  drawIosStatusBar(ctx, ox, "10.06");
  drawTopBar(ctx, ox, isReel ? "Insight reel" : "Insight postingan");

  // Tayangan heading
  ctx.fillStyle = "#141414";
  ctx.font = `700 14px ${font}`;
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.fillText("Tayangan", ox + 18, 70);
  drawInfoCircle(ctx, ox + 18 + ctx.measureText("Tayangan").width + 10, 70);

  // Donut Ring: Magenta #D900C4 (Pengikut) + Purple #6C1BFF (Bukan pengikut)
  const cx = ox + PANEL_W / 2;
  const cy = 188;
  const r = 92;
  const lineW = 8;
  const capRad = lineW / 2 / r;
  const gapRad = 0.08 + capRad * 2;
  const start = -Math.PI / 2;
  const fSweep = (insight.followersPct / 100) * Math.PI * 2;
  ctx.lineWidth = lineW;
  ctx.lineCap = "round";

  if (fSweep > gapRad) {
    ctx.strokeStyle = "#D900C4";
    ctx.beginPath();
    ctx.arc(cx, cy, r, start + gapRad / 2, start + fSweep - gapRad / 2);
    ctx.stroke();
  }

  const nfSweep = Math.PI * 2 - fSweep;
  if (nfSweep > gapRad) {
    ctx.strokeStyle = "#6C1BFF";
    ctx.beginPath();
    ctx.arc(cx, cy, r, start + fSweep + gapRad / 2, start + Math.PI * 2 - gapRad / 2);
    ctx.stroke();
  }

  // Center numbers
  ctx.fillStyle = "#737373";
  ctx.font = `500 11px ${font}`;
  ctx.textAlign = "center";
  ctx.fillText("Tayangan", cx, cy - 18);

  ctx.fillStyle = "#141414";
  ctx.font = `700 28px ${font}`;
  ctx.fillText(fmtIg(insight.viewsInstagram), cx, cy + 10);

  // Legend
  let y = 320;
  const drawLegend = (color: string, label: string, pct: number) => {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(ox + 20, y, 3.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#141414";
    ctx.font = `400 12px ${font}`;
    ctx.textAlign = "left";
    ctx.fillText(label, ox + 30, y);
    ctx.font = `500 12px ${font}`;
    ctx.textAlign = "right";
    ctx.fillText(fmtPctIg(pct), ox + PANEL_W - 18, y);
  };
  drawLegend("#D900C4", "Pengikut", insight.followersPct);
  y += 22;
  drawLegend("#6C1BFF", "Bukan pengikut", insight.nonFollowersPct);

  // Divider
  y += 24;
  ctx.fillStyle = "#F0F0F0";
  ctx.fillRect(ox + 18, y, PANEL_W - 36, 1);

  // Sumber tayangan teratas
  y += 24;
  ctx.fillStyle = "#141414";
  ctx.font = `700 13.5px ${font}`;
  ctx.textAlign = "left";
  ctx.fillText("Sumber tayangan teratas", ox + 18, y);

  y += 24;
  const barW = PANEL_W - 84;
  for (const src of insight.sources) {
    ctx.fillStyle = "#141414";
    ctx.font = `400 11.5px ${font}`;
    ctx.textAlign = "left";
    ctx.fillText(src.label, ox + 18, y);

    const by = y + 14;
    roundRect(ctx, ox + 18, by, barW, 6, 3);
    ctx.fillStyle = "#EBEBEB";
    ctx.fill();

    const fw = Math.max(6, (Math.min(100, src.pct) / 100) * barW);
    roundRect(ctx, ox + 18, by, fw, 6, 3);
    ctx.fillStyle = "#D900C4";
    ctx.fill();

    ctx.fillStyle = "#141414";
    ctx.font = `500 11px ${font}`;
    ctx.textAlign = "right";
    ctx.fillText(fmtPctIg(src.pct), ox + PANEL_W - 18, by + 3);

    y += 42;
  }

  // iOS Home indicator
  ctx.fillStyle = "#141414";
  roundRect(ctx, ox + (PANEL_W - 110) / 2, PANEL_H - 8, 110, 3.5, 2);
  ctx.fill();

  // Panel outline
  ctx.strokeStyle = "#D4D4D4";
  ctx.lineWidth = 1;
  ctx.strokeRect(ox + 0.5, 0.5, PANEL_W - 1, PANEL_H - 1);
  ctx.restore();
}

export async function downloadInsightPng(
  insight: IgInsightMetrics,
  mode: "both" | "left" | "right",
): Promise<void> {
  const thumb = mode === "right" ? null : await loadProxyImage(insight.post.thumb || insight.post.full);
  const gap = 24;
  const totalW = mode === "both" ? PANEL_W * 2 + gap : PANEL_W;
  const canvas = document.createElement("canvas");
  canvas.width = totalW * SCALE;
  canvas.height = PANEL_H * SCALE;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  ctx.scale(SCALE, SCALE);
  ctx.fillStyle = "#FFFFFF";
  ctx.fillRect(0, 0, totalW, PANEL_H);

  if (mode === "left") {
    drawLeftPanel(ctx, 0, insight, thumb);
  } else if (mode === "right") {
    drawRightPanel(ctx, 0, insight);
  } else {
    drawLeftPanel(ctx, 0, insight, thumb);
    drawRightPanel(ctx, PANEL_W + gap, insight);
  }

  const slug = (insight.post.code || "insight").replace(/[^a-z0-9_-]/gi, "-");
  const suffix = mode === "both" ? "iphone-se-2panel" : mode === "left" ? "ringkasan" : "tayangan";
  const a = document.createElement("a");
  a.download = `insight-${slug}-${suffix}.png`;
  a.href = canvas.toDataURL("image/png");
  document.body.appendChild(a);
  a.click();
  a.remove();
}
