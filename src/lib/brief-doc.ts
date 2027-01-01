import type {
  BriefAccent,
  BriefDocument,
  BriefGenerationResult,
  BriefSection,
  ContentCategory,
  ProjectKind,
  SlideFormat,
} from "@/types/studio";

export const PROJECT_KIND_META: Record<
  ProjectKind,
  {
    id: ProjectKind;
    label: string;
    shortBadge: string;
    format: SlideFormat;
    formatLabel: string;
    code: string;
    desc: string;
    showStoryboard: boolean;
  }
> = {
  carousel: {
    id: "carousel",
    label: "Carousel 4:5",
    shortBadge: "CAROUSEL 4:5",
    format: "4:5",
    formatLabel: "Carousel 4:5",
    code: "CR",
    desc: "Feed multi-slide edukasi atau informasi layanan warga.",
    showStoryboard: true,
  },
  reels: {
    id: "reels",
    label: "Reels / Video 9:16",
    shortBadge: "REELS 9:16",
    format: "9:16",
    formatLabel: "Reels 9:16",
    code: "RE",
    desc: "Video vertikal lengkap dengan hook detik, VO, dan scene.",
    showStoryboard: true,
  },
  poster: {
    id: "poster",
    label: "Poster Single 4:5",
    shortBadge: "POSTER 4:5",
    format: "4:5",
    formatLabel: "Poster 4:5",
    code: "PS",
    desc: "Satu visual padat untuk pengumuman, jadwal, atau ajakan.",
    showStoryboard: false,
  },
  custom: {
    id: "custom",
    label: "Catatan Bebas",
    shortBadge: "BEBAS",
    format: "4:5",
    formatLabel: "Desain Bebas",
    code: "BR",
    desc: "Lembar brief fleksibel untuk kebutuhan kampanye atau desain lain.",
    showStoryboard: false,
  },
};

export const BRIEF_ACCENTS: Array<{
  id: BriefAccent;
  label: string;
  bar: string;
  softBg: string;
  text: string;
}> = [
  { id: "red", label: "Merah", bar: "#BE2930", softBg: "#FCECEC", text: "#8E1E24" },
  { id: "yellow", label: "Kuning", bar: "#F6BA42", softBg: "#FEF0C7", text: "#141414" },
  { id: "mint", label: "Mint", bar: "#B6E9D2", softBg: "#E3F6ED", text: "#141414" },
  { id: "orange", label: "Oranye", bar: "#EF844F", softBg: "#FDEFE8", text: "#8B420F" },
  { id: "green", label: "Hijau", bar: "#6DA06F", softBg: "#ECF4EC", text: "#141414" },
];

export function getAccentStyle(accent: BriefAccent) {
  return BRIEF_ACCENTS.find((a) => a.id === accent) ?? BRIEF_ACCENTS[0];
}

export function inferProjectKind(project: {
  projectKind?: ProjectKind;
  format: SlideFormat;
  code?: string;
  briefDoc?: BriefDocument;
}): ProjectKind {
  if (project.projectKind && PROJECT_KIND_META[project.projectKind]) return project.projectKind;
  if (project.briefDoc?.kind && PROJECT_KIND_META[project.briefDoc.kind]) return project.briefDoc.kind;
  if (project.code === "PS") return "poster";
  if (project.code === "BR") return "custom";
  return project.format === "9:16" ? "reels" : "carousel";
}

function makeId(prefix = "sec") {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `${prefix}_${crypto.randomUUID().slice(0, 8)}`;
  }
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
}

export function escapeHtml(raw: string): string {
  return raw
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

const ALLOWED_TAGS = new Set(["b", "strong", "i", "em", "u", "mark", "ul", "ol", "li", "br", "div", "p", "span"]);
const ALLOWED_HL = new Set<BriefAccent>(["red", "yellow", "mint", "orange", "green"]);

/**
 * Hardened allowlist sanitizer safe on both server (Node) and client.
 * Loops until fixed-point to neutralize nested tags like <scr<script>ipt>,
 * handles `>` inside quoted attributes, strips unclosed trailing tags,
 * and keeps only safe Word/Notes formatting tags plus GSM data-hl/data-check.
 */
const TAG_TOKEN_RE = /<\/?([a-zA-Z0-9-]+)((?:"[^"]*"|'[^']*'|[^'">])*)>/g;

export function sanitizeBriefHtml(input: string): string {
  if (!input) return "";
  let out = input;
  let prev = "";
  let guard = 0;
  while (out !== prev && guard < 8) {
    prev = out;
    guard += 1;
    out = out
      .replace(/<(script|style|iframe|object|embed|svg|math|noscript|template)[^>]*>[\s\S]*?(?:<\/\1>|$)/gi, "")
      .replace(/<!--[\s\S]*?-->/g, "")
      .replace(TAG_TOKEN_RE, (match, rawTag: string, rawAttrs: string) => {
        const tag = rawTag.toLowerCase();
        const isClose = match.startsWith("</");
        if (!ALLOWED_TAGS.has(tag)) return "";
        if (isClose) {
          if (tag === "br") return "";
          return `</${tag}>`;
        }
        if (tag === "br") return "<br>";
        if (tag === "mark") {
          const hlMatch = /data-hl\s*=\s*(?:"([^"]*)"|'([^']*)'|([a-z]+))/i.exec(rawAttrs);
          const hlRaw = (hlMatch?.[1] || hlMatch?.[2] || hlMatch?.[3] || "yellow").toLowerCase();
          const hl = ALLOWED_HL.has(hlRaw as BriefAccent) ? hlRaw : "yellow";
          return `<mark data-hl="${hl}">`;
        }
        if (tag === "span") {
          const chkMatch = /data-check\s*=\s*(?:"(1|0)"|'(1|0)'|(1|0))/i.exec(rawAttrs);
          if (chkMatch) {
            return `<span data-check="${chkMatch[1] || chkMatch[2] || chkMatch[3]}">`;
          }
          return "<span>";
        }
        return `<${tag}>`;
      })
      .replace(/<[a-z!/][^>]*$/gi, "");
  }
  if (guard >= 8 && out !== prev) {
    return escapeHtml(stripHtmlToText(input));
  }

  return out.trim();
}

export function stripHtmlToText(html: string): string {
  return html
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|li)>/gi, "\n")
    .replace(/<li[^>]*>/gi, "- ")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export function countBriefWords(doc: Pick<BriefDocument, "sections">): number {
  const txt = doc.sections
    .map((s) => `${s.title} ${stripHtmlToText(s.html)}`)
    .join(" ")
    .trim();
  return txt ? txt.split(/\s+/).filter(Boolean).length : 0;
}

export function createDefaultBriefDoc(
  kind: ProjectKind,
  title = "",
  category: ContentCategory = "A",
): BriefDocument {
  const safeTitle = title.trim();
  let sections: BriefSection[];

  if (kind === "reels") {
    sections = [
      {
        id: makeId(),
        label: "0–3 DTK · HOOK",
        title: "Pembuka & Tarik Perhatian",
        accent: "red",
        durationSec: 3,
        html: safeTitle
          ? `Buka dengan visual paling kuat tentang ${escapeHtml(safeTitle)}. Teks layar singkat: <mark data-hl="yellow">Highlight info utama</mark> agar warga langsung paham.`
          : 'Buka dengan visual paling kuat. Teks layar tegas di 3 detik pertama agar warga langsung berhenti menggulir.',
      },
      {
        id: makeId(),
        label: "4–12 DTK · INFO UTAMA",
        title: "Poin Kunci & Jadwal",
        accent: "yellow",
        durationSec: 8,
        html: "<ul><li>Waktu / lokasi / cakupan layanan resmi.</li><li>Poin yang paling berdampak bagi warga Surabaya.</li><li>Sumber OPD yang terverifikasi.</li></ul>",
      },
      {
        id: makeId(),
        label: "13–20 DTK · VISUAL, VO & CTA",
        title: "Arahan Kamera, Narasi & Penutup",
        accent: "green",
        durationSec: 8,
        html: "Arahan kamera / motion ringan sesuai palet @surabaya. VO singkat, hangat, dan tutup dengan ajakan simpan atau bagikan unggahan.",
      },
    ];
  } else if (kind === "poster") {
    sections = [
      {
        id: makeId(),
        label: "HEADLINE UTAMA",
        title: "Pesan Utama di Poster",
        accent: "red",
        html: safeTitle
          ? `<strong>${escapeHtml(safeTitle)}</strong> — tulis ulang jadi 5–8 kata yang tegas dan mudah terbaca dari layar ponsel.`
          : "Tulis judul utama 5–8 kata yang tegas dan mudah dibaca di layar ponsel.",
      },
      {
        id: makeId(),
        label: "POIN KUNCI",
        title: "Informasi Pendukung",
        accent: "yellow",
        html: "<ul><li>Tanggal, jam, dan lokasi acara / layanan.</li><li>Syarat atau cara akses bagi warga.</li><li>Kontak atau kanal resmi OPD terkait.</li></ul>",
      },
      {
        id: makeId(),
        label: "ARAHAN VISUAL & WAJIB",
        title: "Komposisi, Warna & Elemen Wajib",
        accent: "mint",
        html: "Gunakan palet GSM @surabaya, jaga safe-zone 4:5 (Y:135–1215), sertakan monogram #BanggaSurabaya dan sumber resmi OPD.",
      },
    ];
  } else if (kind === "custom") {
    sections = [
      {
        id: makeId(),
        label: "CATATAN UTAMA",
        title: safeTitle || "Ringkasan Brief",
        accent: "red",
        html: "Tulis bebas tujuan konten, audiens, pesan utama, dan arahan visual untuk tim.",
      },
    ];
  } else {
    sections = [
      {
        id: makeId(),
        label: "SLIDE 01 · HOOK",
        title: safeTitle || "Judul Pembuka",
        accent: "red",
        html: 'Sampaikan inti masalah atau kabar utama dalam 1 kalimat padat. Sorot kata kunci penting seperti <mark data-hl="yellow">tanggal / lokasi</mark>.',
      },
      {
        id: makeId(),
        label: "SLIDE 02 · INFO INTI",
        title: "Apa yang Perlu Diketahui Warga?",
        accent: "yellow",
        html: "<ul><li>Fakta utama 1 dari rilis OPD.</li><li>Fakta utama 2 (jadwal / syarat / lokasi).</li></ul>",
      },
      {
        id: makeId(),
        label: "SLIDE 03 · PANDUAN",
        title: "Langkah Praktis / Alternatif",
        accent: "mint",
        html: "Berikan panduan yang langsung bisa dilakukan warga dengan bahasa sederhana.",
      },
      {
        id: makeId(),
        label: "SLIDE 04 · PENUTUP & CTA",
        title: "Kanal Resmi & Ajakan",
        accent: "green",
        html: "Tutup dengan kontak resmi (mis. Command Center 112) dan ajakan simpan / bagikan informasi.",
      },
    ];
  }

  return {
    kind,
    category,
    sections,
    hashtags: ["#BanggaSurabaya", "#Surabaya"],
    updatedAt: new Date().toISOString(),
  };
}

export function briefDocFromAiResult(
  ai: BriefGenerationResult,
  kind: ProjectKind,
): BriefDocument {
  const accentOrder: BriefAccent[] = ["red", "yellow", "mint", "orange", "green"];
  if (kind === "reels") {
    const durMap = [3, 5, 5, 5, 4];
    let cursor = 0;
    const sections: BriefSection[] = ai.slides.map((s, i) => {
      const dur = durMap[i] ?? 4;
      const start = cursor;
      const end = cursor + dur;
      cursor = end;
      return {
        id: makeId(),
        label: `${start}–${end} DTK · ${s.eyebrow.toUpperCase()}`,
        title: s.headline,
        accent: accentOrder[i % accentOrder.length],
        durationSec: dur,
        html: `<p><mark data-hl="yellow">${escapeHtml(s.subheadline)}</mark></p><p>${escapeHtml(s.body)}</p>`,
      };
    });
    return {
      kind,
      category: ai.contentType,
      sections,
      hashtags: ai.hashtags,
      waBrief: ai.waBrief,
      updatedAt: new Date().toISOString(),
    };
  }

  if (kind === "poster") {
    const first = ai.slides[0];
    const points = ai.slides
      .slice(1, 4)
      .map((s) => `<li><strong>${escapeHtml(s.headline)}:</strong> ${escapeHtml(s.body)}</li>`)
      .join("");
    const last = ai.slides[ai.slides.length - 1];
    return {
      kind,
      category: ai.contentType,
      sections: [
        {
          id: makeId(),
          label: "HEADLINE UTAMA",
          title: first?.headline || "Headline Poster",
          accent: "red",
          html: escapeHtml(first?.subheadline || ""),
        },
        {
          id: makeId(),
          label: "POIN KUNCI",
          title: "Ringkasan Isi Poster",
          accent: "yellow",
          html: points ? `<ul>${points}</ul>` : escapeHtml(first?.body || ""),
        },
        {
          id: makeId(),
          label: "ARAHAN VISUAL & CTA",
          title: "Hierarki, Logo & Penutup",
          accent: "green",
          html: `${escapeHtml(last?.body || "Jaga safe-zone 4:5 (Y:135–1215) dan cantumkan sumber resmi OPD.")}`,
        },
      ],
      hashtags: ai.hashtags,
      waBrief: ai.waBrief,
      updatedAt: new Date().toISOString(),
    };
  }

  const sections: BriefSection[] = ai.slides.map((s, i) => ({
    id: makeId(),
    label: `${kind === "custom" ? `BAGIAN ${String(i + 1).padStart(2, "0")}` : `SLIDE ${String(i + 1).padStart(2, "0")}`} · ${s.eyebrow.toUpperCase()}`,
    title: s.headline,
    accent: accentOrder[i % accentOrder.length],
    html: `<p><strong>${escapeHtml(s.subheadline)}</strong></p><p>${escapeHtml(s.body)}</p>`,
  }));

  return {
    kind,
    category: ai.contentType,
    sections,
    hashtags: ai.hashtags,
    waBrief: ai.waBrief,
    updatedAt: new Date().toISOString(),
  };
}

export function briefDocToPlainText(title: string, doc: BriefDocument, caption?: string): string {
  const meta = PROJECT_KIND_META[doc.kind] ?? PROJECT_KIND_META.carousel;
  const parts = [`${title} (${meta.label})`, ""];
  for (const s of doc.sections) {
    parts.push(`[${s.label}] ${s.title}`);
    const body = stripHtmlToText(s.html);
    if (body) parts.push(body);
    parts.push("");
  }
  if (caption?.trim()) {
    parts.push("Caption:");
    parts.push(caption.trim());
  }
  return parts.join("\n").trim();
}

export function briefDocToWaText(title: string, doc: BriefDocument, opd?: string, dueDate?: string): string {
  const meta = PROJECT_KIND_META[doc.kind] ?? PROJECT_KIND_META.carousel;
  const lines = [
    `*BRIEF ${meta.shortBadge} — ${title}*`,
    ...(opd ? [`OPD/Tim: ${opd}`] : []),
    ...(dueDate ? [`Tenggat: ${dueDate}`] : []),
    "",
  ];
  for (const s of doc.sections) {
    lines.push(`*${s.label}* — ${s.title}`);
    const body = stripHtmlToText(s.html);
    if (body) lines.push(body);
    lines.push("");
  }
  if (doc.hashtags?.length) {
    lines.push(doc.hashtags.join(" "));
  }
  return lines.join("\n").trim();
}

export interface ParsedSeedBrief {
  title: string;
  kind: ProjectKind;
  category: ContentCategory;
  caption?: string;
  hashtags: string[];
  sections: BriefSection[];
  slides: Array<{
    index: number;
    eyebrow: string;
    headline: string;
    subheadline: string;
    body: string;
    footer: string;
    tone: "red" | "cream" | "mint" | "yellow" | "dark";
    wordCount: number;
  }>;
  parsedSlides: boolean;
}

const SLIDE_TONE_ORDER: Array<"red" | "cream" | "mint" | "yellow" | "dark"> = [
  "red",
  "cream",
  "mint",
  "yellow",
  "dark",
];

function trimAtWord(text: string, maxLen: number): string {
  const clean = text.replace(/\s+/g, " ").trim();
  if (clean.length <= maxLen) return clean;
  const sliced = clean.slice(0, maxLen);
  const lastSpace = sliced.lastIndexOf(" ");
  return (lastSpace > Math.floor(maxLen * 0.55) ? sliced.slice(0, lastSpace) : sliced).trim();
}

export function extractSeedMeta(
  rawText: string,
  fallbackKind: ProjectKind = "carousel",
  fallbackCategory: ContentCategory = "A",
): { title: string; kind: ProjectKind; category: ContentCategory } {
  const text = (rawText || "").replace(/\r\n/g, "\n").trim();
  const headerMatch = /^\s*\[Brief\s+([^\]]+)\]/i.exec(text);
  const headerText = headerMatch?.[1] || "";

  let kind: ProjectKind = fallbackKind;
  if (/reels|video|9:16/i.test(headerText)) kind = "reels";
  else if (/poster|single/i.test(headerText)) kind = "poster";
  else if (/carousel|4:5/i.test(headerText)) kind = "carousel";

  let category: ContentCategory = fallbackCategory;
  const catMatch = /\bKategori\s*:?\s*([A-G])\b/i.exec(headerText || text.slice(0, 320));
  if (catMatch) category = catMatch[1].toUpperCase() as ContentCategory;

  const judulLine = text
    .split("\n")
    .map((l) => l.trim())
    .find((l) => /^(?:judul|topik|title)\s*:/i.test(l));
  let title = "";
  if (judulLine) {
    title = judulLine.replace(/^(?:judul|topik|title)\s*:\s*/i, "").replace(/^\*\*|\*\*$/g, "").trim();
  } else {
    const firstUseful = text
      .split("\n")
      .map((l) => l.trim())
      .find(
        (l) =>
          l.length >= 3 &&
          !/^\[Brief\b/i.test(l) &&
          !/^(?:kategori|format|palet|area aman|rekomendasi|slide|scene)\b/i.test(l),
      );
    if (firstUseful) {
      title = firstUseful.replace(/^#+\s*/, "").replace(/^\*\*|\*\*$/g, "").trim();
    }
  }
  return {
    title: trimAtWord(title, 90),
    kind,
    category,
  };
}

function linesToBriefHtml(lines: string[]): string {
  const out: string[] = [];
  for (const raw of lines) {
    const line = raw.trim();
    if (!line) continue;
    const kvMatch = /^(Judul|Sub-hook|Subjudul|Hook|Teks|Isi|Copy|Visual|Arahan Visual|Audio|VO|Voiceover|Catatan|CTA)\s*:\s*(.+)$/i.exec(line);
    if (kvMatch) {
      const k = kvMatch[1];
      const v = kvMatch[2].trim();
      out.push(`<p><strong>${escapeHtml(k)}:</strong> ${escapeHtml(v)}</p>`);
    } else {
      out.push(`<p>${escapeHtml(line)}</p>`);
    }
  }
  return sanitizeBriefHtml(out.join(""));
}

export function parseSeedBriefText(
  rawText: string,
  fallbackKind: ProjectKind = "carousel",
  fallbackTitle = "",
  fallbackCategory: ContentCategory = "A",
): ParsedSeedBrief {
  const text = (rawText || "").replace(/\r\n/g, "\n").trim();
  const meta = extractSeedMeta(text, fallbackKind, fallbackCategory);
  const resolvedTitle = fallbackTitle && !/^\[Brief\b/i.test(fallbackTitle.trim())
    ? trimAtWord(fallbackTitle, 90)
    : meta.title || trimAtWord(fallbackTitle, 90) || "Draf Brief Baru";

  const accentOrder: BriefAccent[] = ["red", "yellow", "mint", "orange", "green"];
  const lines = text.split("\n");

  const hashtags = Array.from(
    new Set(
      (text.match(/#[A-Za-z0-9_]+/g) || [])
        .filter((h) => !/^#[0-9A-Fa-f]{3,8}$/.test(h))
        .slice(0, 12),
    ),
  );

  // Extract standalone `Caption:` block only when no subsequent Slide/Scene headers follow
  const slideLineRe = /^\s*(?:[-*•]\s*|#{1,4}\s*)?(?:\*\*)?(slide|scene)\s*\d+\b/i;
  let captionStartIdx = lines.findIndex((l) => /^\s*(?:#{1,4}\s*|[-*•]\s*)?(?:\*\*)?caption(?:\*\*)?\s*:/i.test(l.trim()));
  if (captionStartIdx >= 0 && lines.slice(captionStartIdx + 1).some((l) => slideLineRe.test(l.trim()))) {
    captionStartIdx = -1;
  }
  let caption: string | undefined;
  const contentLines = captionStartIdx >= 0 ? lines.slice(0, captionStartIdx) : lines;
  if (captionStartIdx >= 0) {
    const capFirst = lines[captionStartIdx].replace(/^\s*(?:#{1,4}\s*|[-*•]\s*)?(?:\*\*)?caption(?:\*\*)?\s*:\s*/i, "").trim();
    const capBody = [capFirst, ...lines.slice(captionStartIdx + 1)].join("\n").trim();
    if (capBody) caption = capBody;
  }

  // Split blocks by `Slide N ...` or `Scene N ...` (supports bullet `- Slide 1 (...) :`, markdown `### Slide 1`, and inline `: body`)
  const slideHeaderRe = /^\s*(?:[-*•]\s*|#{1,4}\s*)?(?:\*\*|__)?(slide|scene)\s*(\d+)\s*(?:\(([^)]+)\))?(?:\s*[-–—·]\s*([^:\n]+?))?(?:\*\*|__)?\s*(?::\s*(.*))?$/i;
  const chunks: Array<{ kindWord: string; num: number; tag: string; lines: string[] }> = [];
  const preamble: string[] = [];
  let current: { kindWord: string; num: number; tag: string; lines: string[] } | null = null;

  for (const rawLine of contentLines) {
    const trimmed = rawLine.trim();
    const m = slideHeaderRe.exec(trimmed);
    if (m) {
      if (current) chunks.push(current);
      const rawTag = (m[3] || m[4] || "")
        .replace(/\(\s*\d+\s*kata[^)]*\)/gi, "")
        .replace(/[:*_]+$/g, "")
        .trim();
      const inlineBody = (m[5] || "").replace(/^\*\*|\*\*$/g, "").trim();
      const initLines: string[] = [];
      if (inlineBody) {
        // Parse `"Headline" — body...` when AI formats a slide on 1 bullet line
        const quotedInline = /^"([^"]{2,140})"\s*[—–-]\s*(.+)$/.exec(inlineBody);
        if (quotedInline) {
          initLines.push(`Judul: ${quotedInline[1].trim()}`);
          initLines.push(`Isi: ${quotedInline[2].trim()}`);
        } else {
          initLines.push(inlineBody);
        }
      }
      current = {
        kindWord: m[1].toUpperCase() === "SCENE" ? "SCENE" : "SLIDE",
        num: Number(m[2]) || chunks.length + 1,
        tag: rawTag,
        lines: initLines,
      };
      continue;
    }
    if (current) {
      current.lines.push(rawLine);
    } else if (trimmed) {
      preamble.push(trimmed);
    }
  }
  if (current) chunks.push(current);

  if (chunks.length >= 1) {
    const sections: BriefSection[] = chunks.map((ch, i) => {
      const numLabel = String(ch.num).padStart(2, "0");
      const defaultTag =
        i === 0 ? "HOOK" : i === chunks.length - 1 ? "PENUTUP & CTA" : "ISI SLIDE";
      const tag = trimAtWord((ch.tag || defaultTag).toUpperCase(), 32);
      const cleanLine = (l: string) => l.trim().replace(/^[-*•]\s*/, "");
      const titleLine = ch.lines
        .map(cleanLine)
        .find((l) => /^(judul|headline|title|hook)\s*:/i.test(l));
      const secTitle = titleLine
        ? titleLine.replace(/^(judul|headline|title|hook)\s*:\s*/i, "").trim()
        : ch.lines
            .map((l) => cleanLine(l))
            .find((l) => l && !/^teks\s*layar\b.*:$/i.test(l) && l !== "---") || `${ch.kindWord} ${ch.num}`;

      // Omit wrapper `Teks Layar (N kata):`, `---` dividers, and duplicate `Judul:`/`Hook:` from body HTML
      const bodyLines = ch.lines.filter((l) => {
        const t = l.trim();
        if (!t || t === "---") return false;
        if (/^teks\s*layar\b.*:$/i.test(t)) return false;
        const c = cleanLine(t);
        if (/^(?:judul|headline|title|hook)\s*:/i.test(c)) return false;
        return true;
      });
      const html = linesToBriefHtml(bodyLines);
      return {
        id: makeId(),
        label: `${ch.kindWord} ${numLabel} · ${tag}`,
        title: trimAtWord(secTitle, 90),
        accent: accentOrder[i % accentOrder.length],
        html: html || `<p>${escapeHtml(secTitle)}</p>`,
      };
    });

    const slides = chunks.map((ch, i) => {
      const findField = (re: RegExp) => {
        const hit = ch.lines
          .map((l) => l.trim().replace(/^[-*•]\s*/, ""))
          .find((l) => re.test(l));
        return hit ? hit.replace(re, "").trim() : "";
      };
      const headline = findField(/^(?:judul|headline|title|hook)\s*:\s*/i) || sections[i].title;
      const subheadline = findField(/^(?:sub-hook|subjudul|hook|subheadline)\s*:\s*/i);
      const body =
        findField(/^(?:teks|isi|copy|vo|voiceover|body)\s*:\s*/i) ||
        findField(/^(?:visual|arahan visual)\s*:\s*/i) ||
        ch.lines.map((l) => l.trim()).find(Boolean) ||
        "";
      const wordCount = `${headline} ${subheadline}`.trim().split(/\s+/).filter(Boolean).length;
      return {
        index: i + 1,
        eyebrow: (ch.tag || (i === 0 ? "Hook" : i === chunks.length - 1 ? "Penutup" : "Info Warga")).slice(0, 40),
        headline: trimAtWord(headline, 120),
        subheadline: trimAtWord(subheadline, 200),
        body: trimAtWord(body, 320),
        footer: i === chunks.length - 1 ? "@surabaya · #BanggaSurabaya" : "@surabaya",
        tone: SLIDE_TONE_ORDER[i % SLIDE_TONE_ORDER.length],
        wordCount,
      };
    });

    // Preserve concise preamble metadata (e.g. Rekomendasi Tayang / Palet) without dumping all slides
    const usefulMeta = preamble.filter(
      (l) => !/^\[Brief\b/i.test(l) && !/^judul\s*:/i.test(l),
    );
    if (usefulMeta.length > 0 && sections[0]) {
      const metaHtml = sanitizeBriefHtml(
        `<p><strong>Catatan:</strong> ${escapeHtml(usefulMeta.join(" · "))}</p>`,
      );
      sections[0].html = `${sections[0].html}${metaHtml}`;
    }

    return {
      title: resolvedTitle,
      kind: meta.kind,
      category: meta.category,
      caption,
      hashtags,
      sections,
      slides,
      parsedSlides: true,
    };
  }

  return {
    title: resolvedTitle,
    kind: meta.kind,
    category: meta.category,
    caption,
    hashtags,
    sections: [],
    slides: [],
    parsedSlides: false,
  };
}
