import "server-only";
import { execFile } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync } from "node:fs";
import { readFile, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { randomUUID } from "node:crypto";
import { isValidProjectId } from "@/lib/format";
import type { CuratedMoodboardImage, MoodboardCurationPlan } from "@/lib/moodboard-search";
import type { MoodboardItem, PublicUserProfile, ReviewProject } from "@/types/studio";

const execFileAsync = promisify(execFile);
const MEDIA_ROOT = path.join(process.cwd(), "data", "media");
const SAFE_DATA_IMAGE_RE = /^data:image\/(?:png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/i;
const SAFE_HEX_RE = /^#[0-9a-f]{6}$/i;
const MAX_SINGLE_EMBED_BYTES = 8 * 1024 * 1024;
const MAX_TOTAL_EMBED_BYTES = 40 * 1024 * 1024;
const MAX_MOODBOARD_PDF_IMAGES = 35;
const MAX_CONCURRENT_PDF_RENDERS = 2;
const MAX_PDF_QUEUE_WAITERS = 16;

let activePdfRenders = 0;
const pdfWaitQueue: Array<() => void> = [];

async function withPdfRenderSlot<T>(fn: () => Promise<T>): Promise<T> {
  if (activePdfRenders >= MAX_CONCURRENT_PDF_RENDERS) {
    if (pdfWaitQueue.length >= MAX_PDF_QUEUE_WAITERS) {
      throw new Error("Antrean render PDF penuh. Coba lagi sebentar.");
    }
    await new Promise<void>((resolve, reject) => {
      let settled = false;
      const timer = setTimeout(() => {
        if (settled) return;
        settled = true;
        const idx = pdfWaitQueue.indexOf(wake);
        if (idx >= 0) pdfWaitQueue.splice(idx, 1);
        reject(new Error("Antrean render PDF habis waktu."));
      }, 30_000);
      const wake = () => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        resolve();
      };
      pdfWaitQueue.push(wake);
    });
  }
  activePdfRenders += 1;
  try {
    return await fn();
  } finally {
    activePdfRenders -= 1;
    const next = pdfWaitQueue.shift();
    if (next) next();
  }
}

export function escapePdfHtml(raw: string): string {
  return raw
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function safeHex(raw?: string): string {
  const trimmed = (raw || "").trim();
  return SAFE_HEX_RE.test(trimmed) ? trimmed : "#141414";
}

export function resolveChromeBinary(): string {
  const fromEnv = (process.env.CHROME_BIN || "").trim();
  if (fromEnv && existsSync(fromEnv)) return fromEnv;
  const candidates = [
    "/opt/google/chrome/chrome",
    "/usr/bin/google-chrome",
    "/usr/bin/chromium",
    "/usr/bin/chromium-browser",
  ];
  return candidates.find((c) => existsSync(c)) || "/opt/google/chrome/chrome";
}

function resolveLocalImageDataUrl(
  projectId: string,
  rawUrl: string | undefined,
  budget: { usedBytes: number },
): string | null {
  if (!rawUrl || !isValidProjectId(projectId)) return null;
  const trimmed = rawUrl.trim();
  if (trimmed.startsWith("data:")) {
    if (!SAFE_DATA_IMAGE_RE.test(trimmed)) return null;
    const estBytes = Math.ceil((trimmed.length * 3) / 4);
    if (estBytes > MAX_SINGLE_EMBED_BYTES || budget.usedBytes + estBytes > MAX_TOTAL_EMBED_BYTES) return null;
    budget.usedBytes += estBytes;
    return trimmed;
  }
  // Never pass arbitrary https:// URLs directly to headless Chrome (prevents SSRF)
  const encodedProj = encodeURIComponent(projectId);
  const pathNoQuery = trimmed.split("?")[0].split("#")[0];
  const exactPrefix = `/api/media/${encodedProj}/`;
  if (!pathNoQuery.startsWith(exactPrefix)) return null;
  const filename = pathNoQuery.slice(exactPrefix.length);
  if (!/^[a-z0-9-]+\.(png|jpg|jpeg|webp|gif)$/i.test(filename)) return null;
  const diskPath = path.join(MEDIA_ROOT, path.basename(projectId), filename);
  if (!existsSync(diskPath)) return null;
  try {
    const st = statSync(diskPath);
    if (!st.isFile() || st.size > MAX_SINGLE_EMBED_BYTES || budget.usedBytes + st.size > MAX_TOTAL_EMBED_BYTES) {
      return null;
    }
    const buf = readFileSync(diskPath);
    budget.usedBytes += buf.length;
    const ext = path.extname(filename).toLowerCase();
    const mime =
      ext === ".jpg" || ext === ".jpeg"
        ? "image/jpeg"
        : ext === ".webp"
          ? "image/webp"
          : ext === ".gif"
            ? "image/gif"
            : "image/png";
    return `data:${mime};base64,${buf.toString("base64")}`;
  } catch {
    return null;
  }
}

function photoCardHtml(img: { dataUrl: string; title: string; label: string }, extraClass = ""): string {
  return `
    <div class="photo-card ${extraClass}">
      <img src="${escapePdfHtml(img.dataUrl)}" alt="${escapePdfHtml(img.title)}" />
      <span class="photo-badge">${escapePdfHtml(img.label)}</span>
    </div>`;
}

export function buildMoodboardBoardHtml(params: {
  project: ReviewProject;
  profile: PublicUserProfile;
  plan: MoodboardCurationPlan;
  images: Array<{ label: string; title: string; dataUrl: string }>;
}): string {
  const { project, profile, plan, images } = params;
  const dateStr = new Date().toISOString().slice(0, 10);
  const formatBadge = project.formatLabel.includes(project.format)
    ? project.formatLabel.toUpperCase()
    : `${project.formatLabel.toUpperCase()} ${project.format}`;
  const subtitle = `${project.opd || "Bidang IKP"} · ${project.formatLabel} · @surabaya`;

  const swatchesHtml = plan.palette
    .slice(0, 6)
    .map(
      (sw) => {
        const cleanHex = safeHex(sw.hex);
        return `
      <div class="swatch-row">
        <div class="swatch-box" style="background:${cleanHex}"></div>
        <div class="swatch-meta">
          <div class="swatch-name">${escapePdfHtml(sw.name)}</div>
          <div class="swatch-sub">${escapePdfHtml(cleanHex)} · ${escapePdfHtml(sw.note)}</div>
        </div>
      </div>`;
      },
    )
    .join("");

  const tagsHtml = plan.tags
    .slice(0, 8)
    .map((t) => `<span class="tag-pill">${escapePdfHtml(t)}</span>`)
    .join("");

  const firstPageImages = images.slice(0, 5);
  const extraImages = images.slice(5);
  const extraPages: Array<typeof extraImages> = [];
  for (let i = 0; i < extraImages.length; i += 6) {
    extraPages.push(extraImages.slice(i, i + 6));
  }
  const totalPages = 1 + extraPages.length;

  const firstGridHtml =
    firstPageImages.length === 0
      ? `<div class="empty-grid">Belum ada foto referensi pada moodboard proyek ini.</div>`
      : firstPageImages
          .map((img, i) => photoCardHtml(img, i === 0 ? "photo-hero" : ""))
          .join("");

  const extraPagesHtml = extraPages
    .map((chunk, pIdx) => {
      const pageNum = pIdx + 2;
      const isLast = pIdx === extraPages.length - 1;
      const cards = chunk.map((img) => photoCardHtml(img)).join("");
      return `
  <div class="board ${isLast ? "" : "page-break-after"}">
    <header class="header header-compact">
      <div>
        <div class="pills">
          <span class="pill pill-red">#BANGGASURABAYA</span>
          <span class="pill pill-neutral">${escapePdfHtml(project.code)}</span>
          <span class="pill pill-yellow">REFERENSI LANJUTAN</span>
        </div>
        <h2 class="title title-sm">${escapePdfHtml(project.title)}</h2>
      </div>
      <div class="pic-card">
        <div class="pic-name">${escapePdfHtml(profile.name)}</div>
        <div class="pic-meta">${dateStr} · Total ${images.length} foto</div>
      </div>
    </header>
    <main class="extra-grid">${cards}</main>
    <footer class="footer">
      <span>Bidang IKP Diskominfo Kota Surabaya · @surabaya</span>
      <span>Papan Moodboard · Hal. ${pageNum} / ${totalPages}</span>
    </footer>
  </div>`;
    })
    .join("\n");

  return `<!doctype html>
<html lang="id">
<head>
  <meta charset="utf-8" />
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline';" />
  <title>Moodboard ${escapePdfHtml(project.code)} — ${escapePdfHtml(project.title)}</title>
  <style>
    @page {
      size: 1600px 900px;
      margin: 0;
    }
    * { box-sizing: border-box; margin: 0; padding: 0; }
    html, body {
      width: 1600px;
      background: #F4F1EA;
      color: #141414;
      font-family: "Inter", "Plus Jakarta Sans", "Noto Sans", system-ui, -apple-system, sans-serif;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }
    .board {
      width: 1600px;
      height: 899px;
      padding: 36px 46px 28px;
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      background: #F4F1EA;
      overflow: hidden;
      break-inside: avoid;
      page-break-inside: avoid;
    }
    .page-break-after { page-break-after: always; break-after: page; }
    .header {
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
      gap: 24px;
      padding-bottom: 18px;
      border-bottom: 1px solid #DFD9CE;
    }
    .header-compact { padding-bottom: 12px; align-items: center; }
    .pills { display: flex; align-items: center; gap: 8px; margin-bottom: 10px; }
    .pill {
      display: inline-flex; align-items: center; border-radius: 999px;
      padding: 4px 12px; font-size: 11px; font-weight: 700; letter-spacing: 0.05em; text-transform: uppercase;
    }
    .pill-red { background: #BE2930; color: #FFFFFF; }
    .pill-neutral { background: #FFFFFF; color: #141414; border: 1px solid #DDD6CA; }
    .pill-yellow { background: #FFF6DC; color: #7A5200; border: 1px solid #EBD48D; }
    .title {
      font-size: 32px; font-weight: 800; letter-spacing: -0.025em; line-height: 1.12;
      color: #141414; max-width: 980px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
    }
    .title-sm { font-size: 24px; }
    .subtitle { margin-top: 6px; font-size: 14px; color: #5C5752; font-weight: 500; }
    .pic-card {
      background: #FFFFFF; border: 1px solid #E5DFD5; border-radius: 14px;
      padding: 12px 18px; text-align: right; min-width: 280px; flex-shrink: 0;
    }
    .pic-name { font-size: 14px; font-weight: 700; color: #141414; }
    .pic-meta { margin-top: 4px; font-size: 11.5px; color: #6B655E; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; }
    .main {
      flex: 1; min-height: 0; display: grid;
      grid-template-columns: 360px 1fr; gap: 22px; padding: 18px 0;
    }
    .left-col { display: flex; flex-direction: column; gap: 16px; min-height: 0; }
    .panel { background: #FFFFFF; border: 1px solid #E5DFD5; border-radius: 16px; padding: 18px 20px; }
    .panel-palette { flex: 1.08; display: flex; flex-direction: column; justify-content: space-between; }
    .panel-typo { flex: 0.92; display: flex; flex-direction: column; justify-content: space-between; }
    .panel-label {
      font-size: 10.5px; font-weight: 700; letter-spacing: 0.08em; text-transform: uppercase;
      color: #7A736A; margin-bottom: 10px;
    }
    .swatch-list { display: flex; flex-direction: column; gap: 10px; }
    .swatch-row { display: flex; align-items: center; gap: 12px; }
    .swatch-box { width: 38px; height: 38px; border-radius: 9px; border: 1px solid rgba(20, 20, 20, 0.1); flex-shrink: 0; }
    .swatch-meta { min-width: 0; flex: 1; }
    .swatch-name { font-size: 13px; font-weight: 700; color: #141414; line-height: 1.25; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .swatch-sub { margin-top: 2px; font-size: 11px; color: #6B655E; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .specimen { font-size: 26px; font-weight: 800; letter-spacing: -0.02em; color: #141414; line-height: 1.1; }
    .specimen-sub { margin-top: 4px; font-size: 15px; font-weight: 700; font-style: italic; color: #BE2930; }
    .typo-note { margin-top: 10px; font-size: 12.5px; line-height: 1.45; color: #5C5752; }
    .tags { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 12px; }
    .tag-pill {
      display: inline-block; border-radius: 999px; border: 1px solid #DFD9CE; background: #FAF8F4;
      padding: 4px 10px; font-size: 10.5px; font-weight: 600; color: #3E3A35;
    }
    .right-grid {
      display: grid; grid-template-columns: 1.22fr 1fr 1fr; grid-template-rows: 1fr 1fr;
      gap: 14px; min-height: 0;
    }
    .extra-grid {
      flex: 1; min-height: 0; display: grid;
      grid-template-columns: repeat(3, 1fr); grid-template-rows: repeat(2, 1fr);
      gap: 16px; padding: 18px 0;
    }
    .photo-card {
      position: relative; border-radius: 16px; overflow: hidden;
      border: 1px solid #DFD9CE; background: #EAE5DC; min-height: 0;
    }
    .photo-hero { grid-row: 1 / 3; }
    .photo-card img { width: 100%; height: 100%; object-fit: cover; display: block; }
    .photo-badge {
      position: absolute; left: 12px; bottom: 12px; border-radius: 999px;
      background: rgba(20, 20, 20, 0.84); color: #FFFFFF; padding: 5px 11px;
      font-size: 10px; font-weight: 700; letter-spacing: 0.06em;
      font-family: ui-monospace, SFMono-Regular, Menlo, monospace; max-width: calc(100% - 24px);
      white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
    }
    .empty-grid {
      grid-column: 1 / -1; grid-row: 1 / -1; border-radius: 16px;
      border: 2px dashed #DDD6CA; display: flex; align-items: center; justify-content: center;
      font-size: 14px; color: #7A736A; background: #FCFBF9;
    }
    .footer {
      display: flex; align-items: center; justify-content: space-between;
      padding-top: 12px; border-top: 1px solid #DFD9CE;
      font-size: 12px; color: #5C5752; font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
    }
  </style>
</head>
<body>
  <div class="board ${extraPages.length > 0 ? "page-break-after" : ""}">
    <header class="header">
      <div>
        <div class="pills">
          <span class="pill pill-red">#BANGGASURABAYA</span>
          <span class="pill pill-neutral">${escapePdfHtml(project.code)}</span>
          <span class="pill pill-yellow">${escapePdfHtml(formatBadge)}</span>
        </div>
        <h1 class="title">${escapePdfHtml(project.title)}</h1>
        <p class="subtitle">${escapePdfHtml(subtitle)}</p>
      </div>
      <div class="pic-card">
        <div class="pic-name">${escapePdfHtml(profile.name)}</div>
        <div class="pic-meta">${escapePdfHtml(profile.opd)} · ${dateStr}</div>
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
            <div class="specimen-sub">${escapePdfHtml(plan.typographySubtitle)}</div>
            <p class="typo-note">${escapePdfHtml(plan.typographyNote)}</p>
          </div>
          <div class="tags">${tagsHtml}</div>
        </section>
      </aside>

      <section class="right-grid">${firstGridHtml}</section>
    </main>

    <footer class="footer">
      <span>Bidang IKP Diskominfo Kota Surabaya · @surabaya</span>
      <span>Papan Moodboard · Hal. 1 / ${totalPages}</span>
    </footer>
  </div>
${extraPagesHtml}
</body>
</html>`;
}

export function buildMoodboardHtmlFromItems(params: {
  project: ReviewProject;
  profile: PublicUserProfile;
  items: MoodboardItem[];
}): string {
  const { project, profile, items } = params;
  const seenHex = new Set<string>();
  const palettes = items
    .filter((i) => i.kind === "palette" && i.hex)
    .filter((i) => {
      const h = i.hex!.trim().toUpperCase();
      if (seenHex.has(h)) return false;
      seenHex.add(h);
      return true;
    })
    .map((i) => ({
      name: i.title,
      hex: i.hex!.trim().toUpperCase(),
      note: i.note || "",
    }));

  const notes = items.filter((i) => i.kind === "note");
  const typoNoteItem = notes.find((n) => /tipografi/i.test(n.title)) ?? notes[0];
  const noteLines = (typoNoteItem?.note || "").split("\n").map((l) => l.trim()).filter(Boolean);
  const tagLine = noteLines.find((l) => /^tag:/i.test(l));
  const tags = tagLine
    ? tagLine.replace(/^tag:\s*/i, "").split(/\s*·\s*|\s*,\s*/).filter(Boolean)
    : ["Editorial", "Natural lighting", "Clean grid", "GSM v1.0"];
  const typoNoteText = noteLines.filter((l) => !/^tag:/i.test(l)).join(" ") || `Referensi visual proyek ${project.title}.`;

  const plan: MoodboardCurationPlan = {
    queries: [],
    palette:
      palettes.length > 0
        ? palettes
        : [
            { name: "Merah Surabaya", hex: "#BE2930", note: "Aksen utama GSM" },
            { name: "Krem Kertas", hex: "#F4F1EA", note: "Kanvas bersih" },
            { name: "Kuning Sorot", hex: "#F6BA42", note: "Kata kunci judul" },
            { name: "Hitam Tinta", hex: "#141414", note: "Kontras teks utama" },
          ],
    typographySubtitle: typoNoteItem?.title.replace(/^Tipografi\s*&\s*Nada\s*—\s*/i, "") || "Editorial @surabaya",
    typographyNote: typoNoteText.slice(0, 260),
    tags,
    model: "saved-board",
  };

  const budget = { usedBytes: 0 };
  const images = items
    .filter((i) => i.kind === "image" && i.url)
    .map((i, idx) => {
      const dataUrl = resolveLocalImageDataUrl(project.id, i.url, budget);
      if (!dataUrl) return null;
      const parts = i.title.split(" — ");
      const label = parts.length > 1 ? parts[0] : String(idx + 1).padStart(2, "0");
      return { label, title: i.title, dataUrl };
    })
    .filter((x): x is NonNullable<typeof x> => Boolean(x))
    .slice(0, MAX_MOODBOARD_PDF_IMAGES);

  return buildMoodboardBoardHtml({ project, profile, plan, images });
}

export async function renderHtmlToPdfBuffer(html: string, prefix: string): Promise<Buffer> {
  const safePrefix = /^[a-z0-9-]+$/i.test(prefix) ? prefix : "svs-pdf";
  return withPdfRenderSlot(async () => {
    const baseTmp = path.join(os.tmpdir(), "svs-pdf");
    mkdirSync(baseTmp, { recursive: true, mode: 0o700 });
    const jobDir = mkdtempSync(path.join(baseTmp, `${safePrefix}-`));
    const userDataDir = path.join(jobDir, "chrome-profile");
    mkdirSync(userDataDir, { recursive: true });
    const htmlPath = path.join(jobDir, "doc.html");
    const pdfPath = path.join(jobDir, "doc.pdf");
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
          "--disable-background-networking",
          "--disable-sync",
          "--no-first-run",
          "--no-pdf-header-footer",
          `--user-data-dir=${userDataDir}`,
          `--print-to-pdf=${pdfPath}`,
          `file://${htmlPath}`,
        ],
        { timeout: 45_000, killSignal: "SIGKILL" },
      );
      return await readFile(pdfPath);
    } finally {
      try {
        rmSync(jobDir, { recursive: true, force: true });
      } catch {
        // ignore cleanup error
      }
    }
  });
}

export async function renderMoodboardPdfBufferFromItems(params: {
  project: ReviewProject;
  profile: PublicUserProfile;
  items: MoodboardItem[];
}): Promise<Buffer> {
  const html = buildMoodboardHtmlFromItems(params);
  return renderHtmlToPdfBuffer(html, "moodboard-pdf");
}

export async function renderMoodboardPdfToMedia(params: {
  project: ReviewProject;
  profile: PublicUserProfile;
  plan: MoodboardCurationPlan;
  images: CuratedMoodboardImage[];
}): Promise<{ filename: string; url: string }> {
  if (!isValidProjectId(params.project.id)) {
    throw new Error("ID proyek tidak valid.");
  }
  const buf = await renderHtmlToPdfBuffer(buildMoodboardBoardHtml(params), "moodboard-pdf");
  const safeProjId = path.basename(params.project.id);
  const mediaDir = path.join(MEDIA_ROOT, safeProjId);
  mkdirSync(mediaDir, { recursive: true });
  const pdfFilename = `mb-${randomUUID().slice(0, 12)}.pdf`;
  await writeFile(path.join(mediaDir, pdfFilename), buf);
  return {
    filename: pdfFilename,
    url: `/api/media/${encodeURIComponent(safeProjId)}/${encodeURIComponent(pdfFilename)}`,
  };
}
