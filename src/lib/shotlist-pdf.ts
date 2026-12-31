import "server-only";
import { escapePdfHtml, renderHtmlToPdfBuffer } from "@/lib/moodboard-pdf";
import type { PublicUserProfile, ReviewProject, StoryboardScene } from "@/types/studio";

export function formatShotlistHms(totalSeconds: number): string {
  const safe = Math.max(0, Math.round(totalSeconds));
  const h = Math.floor(safe / 3600);
  const m = Math.floor((safe % 3600) / 60);
  const s = safe % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

function formatRowDuration(sec: number): string {
  const s = Math.max(0, Number(sec || 0));
  if (s < 60) return `${s % 1 === 0 ? s.toFixed(0) : s.toFixed(1)}s`;
  const m = Math.floor(s / 60);
  const rem = Math.round(s % 60);
  return `${String(m).padStart(2, "0")}:${String(rem).padStart(2, "0")}`;
}

export function buildShotlistPdfHtml(params: {
  project: ReviewProject;
  profile: PublicUserProfile;
  scenes: StoryboardScene[];
}): string {
  const { project, profile, scenes } = params;
  const rows = scenes.filter((s) => s.kind !== "pdf");
  const totalSec = rows.reduce((acc, s) => acc + Math.max(0, Number(s.durationSec || 0)), 0);
  const totalScenes = new Set(rows.map((s) => s.sceneNumber ?? s.order)).size;
  const locations = Array.from(
    new Set(rows.map((s) => (s.location || "").trim()).filter(Boolean)),
  ).join(", ");
  const dateStr = new Date().toISOString().slice(0, 10);

  const bodyRows =
    rows.length === 0
      ? `<tr><td colspan="12" class="empty-row">Belum ada baris shotlist pada proyek ini.</td></tr>`
      : rows
          .map((s) => {
            const scNum = s.sceneNumber ?? s.order;
            const shNum = s.shotNumber ?? 1;
            const textVo = [
              s.onScreenText ? `<strong>Teks:</strong> ${escapePdfHtml(s.onScreenText)}` : "",
              s.voiceover ? `<strong>VO:</strong> ${escapePdfHtml(s.voiceover)}` : "",
            ]
              .filter(Boolean)
              .join("<br/>");
            return `
            <tr>
              <td class="center mono bold">${scNum}</td>
              <td class="center mono bold">${shNum}</td>
              <td class="center mono">${escapePdfHtml(formatRowDuration(s.durationSec))}</td>
              <td>${escapePdfHtml(s.shotSize || "—")}</td>
              <td>${escapePdfHtml(s.movement || "—")}</td>
              <td>${escapePdfHtml(s.gear || "—")}</td>
              <td>${escapePdfHtml(s.location || "—")}</td>
              <td class="center mono bold">${escapePdfHtml(s.extInt || "—")}</td>
              <td><strong>${escapePdfHtml(s.title)}</strong><br/>${escapePdfHtml(s.visual)}</td>
              <td>${textVo || "—"}</td>
              <td class="center">${s.sound === true ? "YA" : s.sound === false ? "VO" : "—"}</td>
              <td class="center">${s.preferred ? "★" : "—"}</td>
            </tr>`;
          })
          .join("");

  return `<!doctype html>
<html lang="id">
<head>
  <meta charset="utf-8" />
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline';" />
  <title>Shotlist ${escapePdfHtml(project.code)} — ${escapePdfHtml(project.title)}</title>
  <style>
    @page { size: A4 landscape; margin: 10mm; }
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      font-family: "Inter", "Plus Jakarta Sans", system-ui, -apple-system, sans-serif;
      color: #141414;
      background: #FFFFFF;
      font-size: 9px;
      line-height: 1.35;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }
    .header {
      background: #141414;
      color: #FFFFFF;
      padding: 10px 14px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      border-radius: 6px 6px 0 0;
    }
    .header h1 { font-size: 14px; font-weight: 800; letter-spacing: 0.02em; }
    .header-sub { font-size: 9px; color: #D4CFC7; margin-top: 2px; }
    .total-box { text-align: right; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; }
    .total-label { font-size: 8px; text-transform: uppercase; letter-spacing: 0.08em; color: #F6BA42; }
    .total-val { font-size: 15px; font-weight: 800; color: #FFFFFF; }
    .meta-grid {
      display: grid;
      grid-template-columns: 1.6fr 1fr;
      gap: 10px;
      border: 1px solid #141414;
      border-top: none;
      padding: 8px 14px;
      background: #FAF8F4;
      font-size: 9px;
    }
    .meta-grid p { margin: 2px 0; }
    .meta-right { text-align: right; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; }
    table {
      width: 100%;
      table-layout: fixed;
      border-collapse: collapse;
      margin-top: 8px;
      font-size: 8px;
    }
    thead { display: table-header-group; }
    tr { break-inside: avoid; page-break-inside: avoid; }
    th {
      background: #EAE5DC;
      color: #141414;
      font-weight: 800;
      text-transform: uppercase;
      letter-spacing: 0.04em;
      font-size: 7.5px;
      padding: 5px 4px;
      border: 1px solid #9B958C;
      text-align: left;
    }
    td {
      padding: 4px 5px;
      border: 1px solid #CFC9BF;
      vertical-align: top;
      overflow-wrap: anywhere;
      word-break: break-word;
    }
    tbody tr:nth-child(even) { background: #FBF9F6; }
    .center { text-align: center; }
    .mono { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; }
    .bold { font-weight: 700; }
    .empty-row { text-align: center; padding: 18px; color: #6B655E; }
    .bar-accent { height: 4px; background: #BE2930; margin-top: 8px; border-radius: 2px; }
  </style>
</head>
<body>
  <header class="header">
    <div>
      <h1>Camera Shot List — ${escapePdfHtml(project.code)}</h1>
      <div class="header-sub">#BanggaSurabaya · Bidang IKP Diskominfo Kota Surabaya</div>
    </div>
    <div class="total-box">
      <div class="total-label">Total Time</div>
      <div class="total-val">${formatShotlistHms(totalSec)}</div>
    </div>
  </header>

  <section class="meta-grid">
    <div>
      <p><strong>Judul:</strong> ${escapePdfHtml(project.title)}</p>
      <p><strong>PIC / Director:</strong> ${escapePdfHtml(project.pic || profile.name)} (${escapePdfHtml(project.opd || profile.opd)})</p>
      <p><strong>Lokasi:</strong> ${escapePdfHtml(locations || "Belum diisi")}</p>
    </div>
    <div class="meta-right">
      <p><strong>Format:</strong> ${escapePdfHtml(project.formatLabel)}</p>
      <p><strong>Tanggal:</strong> ${dateStr}</p>
      <p><strong>Total Scenes / Shots:</strong> ${totalScenes} scene · ${rows.length} shot</p>
    </div>
  </section>

  <table>
    <thead>
      <tr>
        <th class="center" style="width:32px">Sc</th>
        <th class="center" style="width:32px">Sh</th>
        <th class="center" style="width:42px">Durasi</th>
        <th style="width:62px">Size</th>
        <th style="width:68px">Movement</th>
        <th style="width:74px">Gear</th>
        <th style="width:82px">Lokasi</th>
        <th class="center" style="width:36px">E/I</th>
        <th>Visual / Aksi</th>
        <th style="width:128px">Teks / VO</th>
        <th class="center" style="width:34px">Audio</th>
        <th class="center" style="width:32px">Wajib</th>
      </tr>
    </thead>
    <tbody>${bodyRows}</tbody>
  </table>
  <div class="bar-accent"></div>
</body>
</html>`;
}

export async function renderShotlistPdfBuffer(params: {
  project: ReviewProject;
  profile: PublicUserProfile;
  scenes: StoryboardScene[];
}): Promise<Buffer> {
  const html = buildShotlistPdfHtml(params);
  return renderHtmlToPdfBuffer(html, "shotlist-pdf");
}
