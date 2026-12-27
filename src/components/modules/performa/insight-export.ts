import type { IgInsightMetrics } from "@/lib/ig-insight-estimator";
import { formatShortDateId } from "@/lib/format";

const PANEL_W = 390;
const PANEL_H = 844;
const SCALE = 2; // 780 x 1688 px per panel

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

function drawTopBar(ctx: CanvasRenderingContext2D, ox: number, title: string) {
  // Back chevron (<) flush left, matching IG mobile header
  ctx.strokeStyle = "#141414";
  ctx.lineWidth = 2.1;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.beginPath();
  ctx.moveTo(ox + 20, 23);
  ctx.lineTo(ox + 12, 31);
  ctx.lineTo(ox + 20, 39);
  ctx.stroke();

  // Centered bold title
  ctx.fillStyle = "#141414";
  ctx.font = '700 17px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(title, ox + PANEL_W / 2, 31);

  // Horizontal three dots (...) flush right
  ctx.fillStyle = "#141414";
  for (const dx of [-6, 0, 6]) {
    ctx.beginPath();
    ctx.arc(ox + PANEL_W - 22 + dx, 31, 1.9, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawInfoCircle(ctx: CanvasRenderingContext2D, cx: number, cy: number) {
  ctx.save();
  ctx.strokeStyle = "#262626";
  ctx.lineWidth = 1.25;
  ctx.beginPath();
  ctx.arc(cx, cy, 6.2, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = "#262626";
  ctx.beginPath();
  ctx.arc(cx, cy - 2.6, 0.9, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillRect(cx - 0.7, cy - 0.5, 1.4, 4.1);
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
  ctx.lineWidth = 1.9;
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  if (kind === "like") {
    ctx.beginPath();
    ctx.moveTo(0, 7.5);
    ctx.bezierCurveTo(-11, 0, -10, -8.5, -4.5, -8.5);
    ctx.bezierCurveTo(-1.5, -8.5, 0, -5.8, 0, -5.8);
    ctx.bezierCurveTo(0, -5.8, 1.5, -8.5, 4.5, -8.5);
    ctx.bezierCurveTo(10, -8.5, 11, 0, 0, 7.5);
    ctx.closePath();
    ctx.fill();
  } else if (kind === "comment") {
    ctx.beginPath();
    ctx.arc(0, -0.5, 8.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(-2.5, 6.2);
    ctx.lineTo(-7.2, 8.6);
    ctx.lineTo(-5.8, 3.2);
    ctx.closePath();
    ctx.fill();
  } else if (kind === "share") {
    ctx.beginPath();
    ctx.moveTo(-8.5, -6.2);
    ctx.lineTo(8.5, -6.2);
    ctx.lineTo(-1, 8.2);
    ctx.lineTo(-2.2, 0.2);
    ctx.closePath();
    ctx.fill();
  } else if (kind === "repost") {
    ctx.beginPath();
    ctx.arc(0, 0, 6.8, -Math.PI * 0.85, -Math.PI * 0.15);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(0, 0, 6.8, Math.PI * 0.15, Math.PI * 0.85);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(4.2, -5.8);
    ctx.lineTo(7.4, -3.2);
    ctx.lineTo(4.1, -1.3);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(-4.2, 5.8);
    ctx.lineTo(-7.4, 3.2);
    ctx.lineTo(-4.1, 1.3);
    ctx.stroke();
  } else {
    ctx.beginPath();
    ctx.moveTo(-6.2, -8);
    ctx.lineTo(6.2, -8);
    ctx.lineTo(6.2, 8);
    ctx.lineTo(0, 3.4);
    ctx.lineTo(-6.2, 8);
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

  drawTopBar(ctx, ox, isReel ? "Insight reel" : "Insight postingan");

  // Thumbnail
  const tw = isReel ? 112 : 124;
  const th = isReel ? 192 : 155;
  const tx = ox + (PANEL_W - tw) / 2;
  const ty = 64;
  ctx.save();
  roundRect(ctx, tx, ty, tw, th, 14);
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
  roundRect(ctx, tx, ty, tw, th, 14);
  ctx.stroke();

  // Caption + date
  ctx.fillStyle = "#141414";
  ctx.font = `700 13.5px ${font}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "top";
  ctx.fillText(truncateText(ctx, post.title, PANEL_W - 48), ox + PANEL_W / 2, ty + th + 16);

  ctx.fillStyle = "#737373";
  ctx.font = `400 11.5px ${font}`;
  ctx.fillText(
    `${formatShortDateId(post.date)} · @${insight.accountUsername}`,
    ox + PANEL_W / 2,
    ty + th + 36,
  );

  // 5 icons row
  const rowY = ty + th + 82;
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
    ctx.font = `500 13px ${font}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "top";
    ctx.fillText(fmtIg(c.val), cx, rowY + 17);
  });

  // Grey divider band
  const divY = rowY + 52;
  ctx.fillStyle = "#F3F3F3";
  ctx.fillRect(ox, divY, PANEL_W, 7);

  // Ringkasan section
  let y = divY + 28;
  ctx.fillStyle = "#141414";
  ctx.font = `700 16.5px ${font}`;
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.fillText("Ringkasan", ox + 20, y);
  drawInfoCircle(ctx, ox + 20 + ctx.measureText("Ringkasan").width + 13, y);

  y += 34;
  const drawRow = (label: string, val: string, boldVal = false) => {
    ctx.fillStyle = "#141414";
    ctx.font = `400 14.5px ${font}`;
    ctx.textAlign = "left";
    ctx.fillText(label, ox + 20, y);
    ctx.font = `${boldVal ? "600" : "400"} 14.5px ${font}`;
    ctx.textAlign = "right";
    ctx.fillText(val, ox + PANEL_W - 20, y);
  };
  const drawSubRow = (label: string, val: string) => {
    ctx.fillStyle = "#737373";
    ctx.font = `400 12px ${font}`;
    ctx.textAlign = "left";
    ctx.fillText(label, ox + 20, y);
    ctx.textAlign = "right";
    ctx.fillText(val, ox + PANEL_W - 20, y);
  };

  drawRow("Tayangan", fmtIg(insight.viewsTotal), true);
  y += 20;
  drawSubRow("Instagram", fmtIg(insight.viewsInstagram));
  y += 17;
  drawSubRow("Facebook", fmtIg(insight.viewsFacebook));
  y += 34;

  if (isReel) {
    drawRow("Waktu nonton", insight.watchTimeLabel);
    y += 32;
  }
  drawRow("Interaksi", fmtIg(insight.interactionsTotal));
  y += 32;
  drawRow("Aktivitas profil", fmtIg(insight.profileActivity));

  // Bottom divider & Tayangan teaser
  y += 34;
  ctx.fillStyle = "#F3F3F3";
  ctx.fillRect(ox, y, PANEL_W, 7);
  y += 30;
  ctx.fillStyle = "#141414";
  ctx.font = `700 16.5px ${font}`;
  ctx.textAlign = "left";
  ctx.fillText("Tayangan", ox + 20, y);
  drawInfoCircle(ctx, ox + 20 + ctx.measureText("Tayangan").width + 13, y);

  // Peeking donut arc at very bottom matching IG scroll
  ctx.save();
  ctx.beginPath();
  ctx.rect(ox, PANEL_H - 96, PANEL_W, 96);
  ctx.clip();
  ctx.strokeStyle = "#D900C4";
  ctx.lineWidth = 11;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.arc(ox + PANEL_W / 2, PANEL_H + 56, 126, Math.PI * 1.15, Math.PI * 1.85);
  ctx.stroke();
  ctx.restore();

  // Panel crisp hairline border
  ctx.strokeStyle = "#D9D9D9";
  ctx.lineWidth = 1.5;
  ctx.strokeRect(ox + 0.75, 0.75, PANEL_W - 1.5, PANEL_H - 1.5);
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

  drawTopBar(ctx, ox, isReel ? "Insight reel" : "Insight postingan");

  // Tayangan heading
  ctx.fillStyle = "#141414";
  ctx.font = `700 16.5px ${font}`;
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.fillText("Tayangan", ox + 20, 74);
  drawInfoCircle(ctx, ox + 20 + ctx.measureText("Tayangan").width + 13, 74);

  // Donut Ring: Magenta #D900C4 (Pengikut) clockwise from 12 o'clock, Purple #6C1BFF (Bukan pengikut)
  const cx = ox + PANEL_W / 2;
  const cy = 240;
  const r = 122;
  const lineW = 12;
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
  ctx.font = `500 12px ${font}`;
  ctx.textAlign = "center";
  ctx.fillText("Tayangan", cx, cy - 22);

  ctx.fillStyle = "#141414";
  ctx.font = `700 36px ${font}`;
  ctx.fillText(fmtIg(insight.viewsInstagram), cx, cy + 12);

  // Legend
  let y = 414;
  const drawLegend = (color: string, label: string, pct: number) => {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(ox + 24, y, 4.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#141414";
    ctx.font = `400 14px ${font}`;
    ctx.textAlign = "left";
    ctx.fillText(label, ox + 36, y);
    ctx.font = `500 14px ${font}`;
    ctx.textAlign = "right";
    ctx.fillText(fmtPctIg(pct), ox + PANEL_W - 20, y);
  };
  drawLegend("#D900C4", "Pengikut", insight.followersPct);
  y += 28;
  drawLegend("#6C1BFF", "Bukan pengikut", insight.nonFollowersPct);

  // Divider
  y += 30;
  ctx.fillStyle = "#EFEFEF";
  ctx.fillRect(ox + 20, y, PANEL_W - 40, 1);

  // Sumber tayangan teratas
  y += 28;
  ctx.fillStyle = "#141414";
  ctx.font = `700 16px ${font}`;
  ctx.textAlign = "left";
  ctx.fillText("Sumber tayangan teratas", ox + 20, y);

  y += 30;
  const barW = PANEL_W - 96;
  for (const src of insight.sources) {
    ctx.fillStyle = "#141414";
    ctx.font = `400 13.5px ${font}`;
    ctx.textAlign = "left";
    ctx.fillText(src.label, ox + 20, y);

    const by = y + 18;
    roundRect(ctx, ox + 20, by, barW, 8, 4);
    ctx.fillStyle = "#EBEBEB";
    ctx.fill();

    const fw = Math.max(8, (Math.min(100, src.pct) / 100) * barW);
    roundRect(ctx, ox + 20, by, fw, 8, 4);
    ctx.fillStyle = "#D900C4";
    ctx.fill();

    ctx.fillStyle = "#141414";
    ctx.font = `500 13px ${font}`;
    ctx.textAlign = "right";
    ctx.fillText(fmtPctIg(src.pct), ox + PANEL_W - 20, by + 4);

    y += 50;
  }

  // Panel crisp hairline border
  ctx.strokeStyle = "#D9D9D9";
  ctx.lineWidth = 1.5;
  ctx.strokeRect(ox + 0.75, 0.75, PANEL_W - 1.5, PANEL_H - 1.5);
  ctx.restore();
}

export async function downloadInsightPng(
  insight: IgInsightMetrics,
  mode: "both" | "left" | "right",
): Promise<void> {
  const thumb = mode === "right" ? null : await loadProxyImage(insight.post.thumb || insight.post.full);
  const gap = 28;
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
  const suffix = mode === "both" ? "2panel" : mode === "left" ? "ringkasan" : "tayangan";
  const a = document.createElement("a");
  a.download = `insight-${slug}-${suffix}.png`;
  a.href = canvas.toDataURL("image/png");
  document.body.appendChild(a);
  a.click();
  a.remove();
}
