import "server-only";
import { execFile } from "node:child_process";
import { mkdirSync, unlinkSync } from "node:fs";
import { writeFile } from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";
import { randomUUID } from "node:crypto";
import type { CuratedMoodboardImage, MoodboardCurationPlan } from "@/lib/moodboard-search";
import type { PublicUserProfile, ReviewProject } from "@/types/studio";

const execFileAsync = promisify(execFile);

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function resolveChromeBinary(): string {
  const fromEnv = (process.env.CHROME_BIN || "").trim();
  if (fromEnv) return fromEnv;
  return "/opt/google/chrome/chrome";
}

export function buildMoodboardBoardHtml(params: {
  project: ReviewProject;
  profile: PublicUserProfile;
  plan: MoodboardCurationPlan;
  images: CuratedMoodboardImage[];
}): string {
  const { project, profile, plan, images } = params;
  const dateStr = new Date().toISOString().slice(0, 10);
  const formatBadge = project.formatLabel.includes(project.format)
    ? project.formatLabel.toUpperCase()
    : `${project.formatLabel.toUpperCase()} ${project.format}`;
  const subtitle = `${project.opd || "Bidang IKP"} · ${project.formatLabel} · @surabaya`;

  const swatchesHtml = plan.palette
    .slice(0, 5)
    .map(
      (sw) => `
      <div class="swatch-row">
        <div class="swatch-box" style="background:${escapeHtml(sw.hex)}"></div>
        <div class="swatch-meta">
          <div class="swatch-name">${escapeHtml(sw.name)}</div>
          <div class="swatch-sub">${escapeHtml(sw.hex)} · ${escapeHtml(sw.note)}</div>
        </div>
      </div>`,
    )
    .join("");

  const tagsHtml = plan.tags
    .slice(0, 5)
    .map((t) => `<span class="tag-pill">${escapeHtml(t)}</span>`)
    .join("");

  const [img0, img1, img2, img3, img4] = images;

  const photoCard = (img: CuratedMoodboardImage, extraClass = "") => `
    <div class="photo-card ${extraClass}">
      <img src="${img.dataUrl}" alt="${escapeHtml(img.title)}" />
      <span class="photo-badge">${escapeHtml(img.label)}</span>
    </div>`;

  return `<!doctype html>
<html lang="id">
<head>
  <meta charset="utf-8" />
  <title>Moodboard ${escapeHtml(project.code)} — ${escapeHtml(project.title)}</title>
  <style>
    @page {
      size: 1600px 900px;
      margin: 0;
    }
    * {
      box-sizing: border-box;
      margin: 0;
      padding: 0;
    }
    html, body {
      width: 1600px;
      height: 900px;
      overflow: hidden;
      background: #F4F1EA;
      color: #141414;
      font-family: "Inter", "Plus Jakarta Sans", "Noto Sans", system-ui, -apple-system, sans-serif;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }
    .board {
      width: 1600px;
      height: 900px;
      padding: 36px 46px 28px;
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      background: #F4F1EA;
    }
    .header {
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
      gap: 24px;
      padding-bottom: 18px;
      border-bottom: 1px solid #DFD9CE;
    }
    .pills {
      display: flex;
      align-items: center;
      gap: 8px;
      margin-bottom: 10px;
    }
    .pill {
      display: inline-flex;
      align-items: center;
      border-radius: 999px;
      padding: 4px 12px;
      font-size: 11px;
      font-weight: 700;
      letter-spacing: 0.05em;
      text-transform: uppercase;
    }
    .pill-red {
      background: #BE2930;
      color: #FFFFFF;
    }
    .pill-neutral {
      background: #FFFFFF;
      color: #141414;
      border: 1px solid #DDD6CA;
    }
    .pill-yellow {
      background: #FFF6DC;
      color: #7A5200;
      border: 1px solid #EBD48D;
    }
    .title {
      font-size: 32px;
      font-weight: 800;
      letter-spacing: -0.025em;
      line-height: 1.12;
      color: #141414;
      max-width: 980px;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .subtitle {
      margin-top: 6px;
      font-size: 14px;
      color: #5C5752;
      font-weight: 500;
    }
    .pic-card {
      background: #FFFFFF;
      border: 1px solid #E5DFD5;
      border-radius: 14px;
      padding: 12px 18px;
      text-align: right;
      min-width: 280px;
      flex-shrink: 0;
    }
    .pic-name {
      font-size: 14px;
      font-weight: 700;
      color: #141414;
    }
    .pic-meta {
      margin-top: 4px;
      font-size: 11.5px;
      color: #6B655E;
      font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
    }
    .main {
      flex: 1;
      min-height: 0;
      display: grid;
      grid-template-columns: 360px 1fr;
      gap: 22px;
      padding: 18px 0;
    }
    .left-col {
      display: flex;
      flex-direction: column;
      gap: 16px;
      min-height: 0;
    }
    .panel {
      background: #FFFFFF;
      border: 1px solid #E5DFD5;
      border-radius: 16px;
      padding: 18px 20px;
    }
    .panel-palette {
      flex: 1.08;
      display: flex;
      flex-direction: column;
      justify-content: space-between;
    }
    .panel-typo {
      flex: 0.92;
      display: flex;
      flex-direction: column;
      justify-content: space-between;
    }
    .panel-label {
      font-size: 10.5px;
      font-weight: 700;
      letter-spacing: 0.08em;
      text-transform: uppercase;
      color: #7A736A;
      margin-bottom: 10px;
    }
    .swatch-list {
      display: flex;
      flex-direction: column;
      gap: 11px;
    }
    .swatch-row {
      display: flex;
      align-items: center;
      gap: 12px;
    }
    .swatch-box {
      width: 42px;
      height: 42px;
      border-radius: 9px;
      border: 1px solid rgba(20, 20, 20, 0.1);
      flex-shrink: 0;
    }
    .swatch-meta {
      min-width: 0;
      flex: 1;
    }
    .swatch-name {
      font-size: 13px;
      font-weight: 700;
      color: #141414;
      line-height: 1.25;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .swatch-sub {
      margin-top: 2px;
      font-size: 11px;
      color: #6B655E;
      font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .specimen {
      font-size: 26px;
      font-weight: 800;
      letter-spacing: -0.02em;
      color: #141414;
      line-height: 1.1;
    }
    .specimen-sub {
      margin-top: 4px;
      font-size: 15px;
      font-weight: 700;
      font-style: italic;
      color: #BE2930;
    }
    .typo-note {
      margin-top: 10px;
      font-size: 12.5px;
      line-height: 1.45;
      color: #5C5752;
    }
    .tags {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
      margin-top: 12px;
    }
    .tag-pill {
      display: inline-block;
      border-radius: 999px;
      border: 1px solid #DFD9CE;
      background: #FAF8F4;
      padding: 4px 10px;
      font-size: 10.5px;
      font-weight: 600;
      color: #3E3A35;
    }
    .right-grid {
      display: grid;
      grid-template-columns: 1.22fr 1fr 1fr;
      grid-template-rows: 1fr 1fr;
      gap: 14px;
      min-height: 0;
    }
    .photo-card {
      position: relative;
      border-radius: 16px;
      overflow: hidden;
      border: 1px solid #DFD9CE;
      background: #EAE5DC;
      min-height: 0;
    }
    .photo-hero {
      grid-row: 1 / 3;
    }
    .photo-card img {
      width: 100%;
      height: 100%;
      object-fit: cover;
      display: block;
    }
    .photo-badge {
      position: absolute;
      left: 12px;
      bottom: 12px;
      border-radius: 999px;
      background: rgba(20, 20, 20, 0.82);
      color: #FFFFFF;
      padding: 5px 11px;
      font-size: 10px;
      font-weight: 700;
      letter-spacing: 0.06em;
      font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
    }
    .footer {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding-top: 12px;
      border-top: 1px solid #DFD9CE;
      font-size: 12px;
      color: #5C5752;
      font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
    }
  </style>
</head>
<body>
  <div class="board">
    <header class="header">
      <div>
        <div class="pills">
          <span class="pill pill-red">#BANGGASURABAYA</span>
          <span class="pill pill-neutral">${escapeHtml(project.code)}</span>
          <span class="pill pill-yellow">${escapeHtml(formatBadge)}</span>
        </div>
        <h1 class="title">${escapeHtml(project.title)}</h1>
        <p class="subtitle">${escapeHtml(subtitle)}</p>
      </div>
      <div class="pic-card">
        <div class="pic-name">${escapeHtml(profile.name)}</div>
        <div class="pic-meta">${escapeHtml(profile.opd)} · ${dateStr}</div>
      </div>
    </header>

    <main class="main">
      <aside class="left-col">
        <section class="panel panel-palette">
          <div class="panel-label">PALET WARNA</div>
          <div class="swatch-list">${swatchesHtml}</div>
        </section>

        <section class="panel panel-typo">
          <div>
            <div class="panel-label">TIPOGRAFI &amp; NADA</div>
            <div class="specimen">Aa Bb 01</div>
            <div class="specimen-sub">${escapeHtml(plan.typographySubtitle)}</div>
            <p class="typo-note">${escapeHtml(plan.typographyNote)}</p>
          </div>
          <div class="tags">${tagsHtml}</div>
        </section>
      </aside>

      <section class="right-grid">
        ${photoCard(img0, "photo-hero")}
        ${photoCard(img1)}
        ${photoCard(img2)}
        ${photoCard(img3)}
        ${photoCard(img4)}
      </section>
    </main>

    <footer class="footer">
      <span>Bidang IKP Diskominfo Kota Surabaya · @surabaya</span>
      <span>Papan Moodboard Kurasi Pinterest · Hal. 1 / 1</span>
    </footer>
  </div>
</body>
</html>`;
}

export async function renderMoodboardPdfToMedia(params: {
  project: ReviewProject;
  profile: PublicUserProfile;
  plan: MoodboardCurationPlan;
  images: CuratedMoodboardImage[];
}): Promise<{ filename: string; url: string }> {
  const safeProjId = path.basename(params.project.id);
  const mediaDir = path.join(process.cwd(), "data", "media", safeProjId);
  mkdirSync(mediaDir, { recursive: true });

  const tmpDir = "/tmp/opencode/moodboard-pdf";
  mkdirSync(tmpDir, { recursive: true });

  const uuid = randomUUID().slice(0, 12);
  const htmlPath = path.join(tmpDir, `mb-${uuid}.html`);
  const pdfFilename = `mb-${uuid}.pdf`;
  const pdfPath = path.join(mediaDir, pdfFilename);

  const html = buildMoodboardBoardHtml(params);
  await writeFile(htmlPath, html, "utf8");

  const chromeBin = resolveChromeBinary();
  try {
    await execFileAsync(
      chromeBin,
      [
        "--headless=new",
        "--no-sandbox",
        "--disable-gpu",
        "--disable-dev-shm-usage",
        "--no-pdf-header-footer",
        `--print-to-pdf=${pdfPath}`,
        `file://${htmlPath}`,
      ],
      { timeout: 30_000 },
    );
  } finally {
    try {
      unlinkSync(htmlPath);
    } catch {
      // ignore cleanup
    }
  }

  return {
    filename: pdfFilename,
    url: `/api/media/${encodeURIComponent(safeProjId)}/${encodeURIComponent(pdfFilename)}`,
  };
}
