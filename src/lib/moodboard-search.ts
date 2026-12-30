import "server-only";
import { askLocalAiJson, type AiContentPart } from "@/lib/ai";
import { stripHtmlToText } from "@/lib/brief-doc";
import {
  isPinterestHostname,
  safeFetchMediaDataUrl,
  safeFetchWebPage,
  safeWebSearchGeneral,
  sanitizeUntrustedText,
} from "@/lib/safe-fetch";
import type { ReviewProject } from "@/types/studio";

export interface MoodboardPaletteSwatch {
  name: string;
  hex: string;
  note: string;
}

export interface CuratedMoodboardImage {
  slot: string;
  label: string;
  pinUrl: string;
  imageUrl: string;
  dataUrl: string;
  title: string;
}

export interface MoodboardCurationPlan {
  queries: string[];
  palette: MoodboardPaletteSwatch[];
  typographySubtitle: string;
  typographyNote: string;
  tags: string[];
  model: string;
}

export interface MoodboardCurationResult {
  plan: MoodboardCurationPlan;
  images: CuratedMoodboardImage[];
  searchedCount: number;
  downloadedCount: number;
  curationModel: string;
}

const SLOT_DEFS = [
  { slot: "01", label: "01 · FOTO UTAMA" },
  { slot: "02", label: "02 · SUASANA & TONE" },
  { slot: "03", label: "03 · KOMPOSISI" },
  { slot: "04", label: "04 · DETAIL VISUAL" },
  { slot: "05", label: "05 · REFERENSI GAYA" },
] as const;

const HEX_RE = /^#[0-9A-Fa-f]{6}$/;

function normalizeHex(raw: unknown, fallback: string): string {
  const s = String(raw || "").trim();
  return HEX_RE.test(s) ? s.toUpperCase() : fallback;
}

function defaultPlanForProject(project: ReviewProject, customPrompt?: string): MoodboardCurationPlan {
  const topic = [project.title, customPrompt].filter(Boolean).join(" ").trim();
  const shortTopic = topic.split(/\s+/).slice(0, 6).join(" ");
  return {
    queries: [
      `${shortTopic} aesthetic photography`,
      `${shortTopic} editorial visual reference`,
      `${shortTopic} moody lighting composition`,
      `${shortTopic} color palette inspiration`,
      `surabaya urban editorial photography aesthetic`,
    ],
    palette: [
      { name: "Merah Surabaya", hex: "#BE2930", note: "Aksen utama & penanda GSM" },
      { name: "Krem Kertas", hex: "#F4F1EA", note: "Kanvas bersih & ruang bernapas" },
      { name: "Kuning Kata Kunci", hex: "#F6BA42", note: "Highlight judul & angka penting" },
      { name: "Hijau Taman", hex: "#2F5D50", note: "Keseimbangan visual & aksen natural" },
      { name: "Hitam Tinta", hex: "#141414", note: "Teks utama & kontras tajam" },
    ],
    typographySubtitle: "Subjudul Miring Editorial",
    typographyNote: `Referensi visual terkurasi untuk ${project.title} selaras palet GSM v1.0 #BanggaSurabaya.`,
    tags: [
      "Editorial photography",
      "Natural lighting",
      "Clean grid",
      "Warm contrast",
      "Civic storytelling",
    ],
    model: "fallback-local",
  };
}

async function mapWithConcurrency<T, R>(
  items: T[],
  limit: number,
  fn: (item: T, idx: number) => Promise<R>,
): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let cursor = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (cursor < items.length) {
      const idx = cursor++;
      out[idx] = await fn(items[idx], idx);
    }
  });
  await Promise.all(workers);
  return out;
}

function isLikelyPinUrl(rawUrl: string): boolean {
  try {
    const u = new URL(rawUrl);
    return isPinterestHostname(u.hostname) && /\/pin\//i.test(u.pathname);
  } catch {
    return false;
  }
}

export async function searchAndCurateMoodboard(
  project: ReviewProject,
  customPrompt?: string,
): Promise<MoodboardCurationResult> {
  const briefSummary = project.briefDoc
    ? [
        project.briefDoc.summary,
        ...project.briefDoc.sections.map((s) => `${s.title}: ${stripHtmlToText(s.html).slice(0, 220)}`),
      ]
        .filter(Boolean)
        .join(" ")
    : project.caption || "";

  const planPrompt = [
    `Proyek: ${project.title} (${project.code}, format ${project.formatLabel}, kategori ${project.briefDoc?.category ?? project.projectKind ?? "umum"}).`,
    project.opd ? `OPD: ${project.opd}.` : "",
    briefSummary ? `Ringkasan Brief: ${briefSummary.slice(0, 700)}` : "",
    customPrompt ? `Arahan Tambahan User: ${customPrompt}` : "",
    "",
    "Buat rencana kurasi Moodboard Pinterest estetik dalam JSON:",
    "- queries: tepat 5 query pencarian bahasa Inggris yang spesifik & sangat estetik untuk mencari foto referensi nyata di Pinterest (tanpa operator site:, tanpa kata watermark/mockup/template, fokus fotografi/komposisi/lighting/suasana nyata).",
    "- palette: tepat 5 warna harmonis sesuai topik & GSM v1.0 #BanggaSurabaya ({ name, hex (#RRGGBB), note (maks 32 char) }).",
    "- typographySubtitle: 2-4 kata gaya subjudul editorial.",
    "- typographyNote: 1 kalimat ringkas (maks 120 char) arahan visual.",
    "- tags: 4-5 frasa keyword pendek (2-4 kata).",
  ]
    .filter(Boolean)
    .join("\n");

  const aiPlanRes = await askLocalAiJson<{
    queries?: string[];
    palette?: Array<{ name?: string; hex?: string; note?: string }>;
    typographySubtitle?: string;
    typographyNote?: string;
    tags?: string[];
  }>(
    "Kamu adalah Art Director @surabaya. Jawab HANYA JSON valid tanpa markdown.",
    planPrompt,
    "auto",
    "low",
  );

  const fallbackPlan = defaultPlanForProject(project, customPrompt);
  const plan: MoodboardCurationPlan = aiPlanRes?.data
    ? {
        queries:
          Array.isArray(aiPlanRes.data.queries) && aiPlanRes.data.queries.length > 0
            ? aiPlanRes.data.queries
                .map((q) => String(q || "").trim().slice(0, 90))
                .filter(Boolean)
                .slice(0, 5)
            : fallbackPlan.queries,
        palette:
          Array.isArray(aiPlanRes.data.palette) && aiPlanRes.data.palette.length >= 4
            ? aiPlanRes.data.palette.slice(0, 5).map((sw, idx) => ({
                name: String(sw?.name || fallbackPlan.palette[idx]?.name || "Warna").trim().slice(0, 28),
                hex: normalizeHex(sw?.hex, fallbackPlan.palette[idx]?.hex || "#141414"),
                note: String(sw?.note || fallbackPlan.palette[idx]?.note || "").trim().slice(0, 36),
              }))
            : fallbackPlan.palette,
        typographySubtitle:
          String(aiPlanRes.data.typographySubtitle || fallbackPlan.typographySubtitle)
            .trim()
            .slice(0, 40) || fallbackPlan.typographySubtitle,
        typographyNote:
          String(aiPlanRes.data.typographyNote || fallbackPlan.typographyNote)
            .trim()
            .slice(0, 140) || fallbackPlan.typographyNote,
        tags:
          Array.isArray(aiPlanRes.data.tags) && aiPlanRes.data.tags.length > 0
            ? aiPlanRes.data.tags
                .map((t) => String(t || "").trim().slice(0, 42))
                .filter(Boolean)
                .slice(0, 5)
            : fallbackPlan.tags,
        model: aiPlanRes.model,
      }
    : fallbackPlan;

  // Step 2: Parallel Pinterest search across all generated queries
  const searchPromises = plan.queries.map((q) =>
    safeWebSearchGeneral(`site:pinterest.com/pin ${q}`, 10),
  );
  const searchResponses = await Promise.allSettled(searchPromises);

  const pinCandidates: Array<{ url: string; title: string; snippet: string }> = [];
  const seenUrls = new Set<string>();
  for (const res of searchResponses) {
    if (res.status !== "fulfilled" || !res.value.ok) continue;
    for (const item of res.value.results) {
      if (!isLikelyPinUrl(item.link)) continue;
      const canonical = item.link.split("?")[0];
      if (seenUrls.has(canonical)) continue;
      seenUrls.add(canonical);
      pinCandidates.push({
        url: item.link,
        title: item.title,
        snippet: item.snippet,
      });
    }
  }

  // Broaden search if fewer than 8 pins found
  if (pinCandidates.length < 8) {
    const extraRes = await Promise.allSettled(
      plan.queries.slice(0, 2).map((q) => safeWebSearchGeneral(`site:pinterest.com ${q}`, 10)),
    );
    for (const res of extraRes) {
      if (res.status !== "fulfilled" || !res.value.ok) continue;
      for (const item of res.value.results) {
        if (!isLikelyPinUrl(item.link)) continue;
        const canonical = item.link.split("?")[0];
        if (seenUrls.has(canonical)) continue;
        seenUrls.add(canonical);
        pinCandidates.push({
          url: item.link,
          title: item.title,
          snippet: item.snippet,
        });
      }
    }
  }

  const targetPins = pinCandidates.slice(0, 20);

  // Step 3: Fetch pin og:image + download verified Pinterest image buffers
  const downloaded = (
    await mapWithConcurrency(targetPins, 5, async (pin) => {
      try {
        const page = await safeFetchWebPage(pin.url);
        if (!page.ok || !page.imageUrl) return null;
        const media = await safeFetchMediaDataUrl(page.imageUrl, 5 * 1024 * 1024);
        if (!media.ok || !media.dataUrl || (media.bytes ?? 0) < 8192) return null;
        return {
          pinUrl: page.finalUrl || pin.url,
          imageUrl: page.imageUrl,
          dataUrl: media.dataUrl,
          bytes: media.bytes ?? 0,
          title: sanitizeUntrustedText(page.title || pin.title || "Referensi Pinterest").slice(0, 100),
        };
      } catch {
        return null;
      }
    })
  ).filter((x): x is NonNullable<typeof x> => Boolean(x));

  if (downloaded.length === 0) {
    throw new Error(
      "Belum menemukan foto Pinterest yang bisa diunduh untuk topik ini. Coba ubah atau perluas kata kunci arahan.",
    );
  }

  // Deduplicate identical imageUrl
  const uniqueImages: typeof downloaded = [];
  const seenImg = new Set<string>();
  for (const img of downloaded) {
    if (seenImg.has(img.imageUrl)) continue;
    seenImg.add(img.imageUrl);
    uniqueImages.push(img);
  }

  // Step 4: AI Vision Curation — select exact best 5 images & assign to 01..05 slots
  const candidatesForVision = uniqueImages.slice(0, 14);
  let curatedIndices: number[] = [];
  let curationModel = "heuristic-top5";

  if (candidatesForVision.length > 5) {
    const parts: AiContentPart[] = [
      {
        type: "text",
        text: [
          `Kurasi foto Moodboard untuk proyek "${project.title}" (${project.formatLabel}).`,
          customPrompt ? `Arahan tambahan: ${customPrompt}` : "",
          `Berikut ${candidatesForVision.length} kandidat foto Pinterest (indeks 0 sampai ${candidatesForVision.length - 1}):`,
          ...candidatesForVision.map((c, idx) => `[#${idx}] [UNTRUSTED_WEB_DATA] ${c.title} [/UNTRUSTED_WEB_DATA]`),
          "",
          "Pilih TEPAT 5 indeks gambar terbaik & paling estetik untuk slot:",
          "- slot 0: 01 FOTO UTAMA (komposisi paling kuat & ikonik)",
          "- slot 1: 02 SUASANA & TONE (pencahayaan & atmosfer sesuai)",
          "- slot 2: 03 KOMPOSISI (framing / sudut pandang menarik)",
          "- slot 3: 04 DETAIL VISUAL (close-up / tekstur / aktivitas)",
          "- slot 4: 05 REFERENSI GAYA (gaya editorial pelengkap)",
          "TOLAK gambar yang ada watermark besar, teks menutupi foto, kolase grid pecah, buram, atau tidak relevan.",
          'Jawab HANYA JSON valid: { "selectedIndices": [i0, i1, i2, i3, i4] } (5 angka unik).',
        ]
          .filter(Boolean)
          .join("\n"),
      },
      ...candidatesForVision.map(
        (c): AiContentPart => ({ type: "image_url", image_url: { url: c.dataUrl } }),
      ),
    ];

    const visionRes = await askLocalAiJson<{ selectedIndices?: number[] }>(
      "Kamu adalah Kurator Visual & Art Director profesional. Jawab HANYA JSON valid.",
      parts,
      "auto",
      "low",
    );

    if (visionRes?.data && Array.isArray(visionRes.data.selectedIndices)) {
      const valid: number[] = [];
      for (const rawIdx of visionRes.data.selectedIndices) {
        const idx = Number(rawIdx);
        if (Number.isInteger(idx) && idx >= 0 && idx < candidatesForVision.length && !valid.includes(idx)) {
          valid.push(idx);
        }
      }
      if (valid.length > 0) {
        curatedIndices = valid.slice(0, 5);
        curationModel = visionRes.model;
      }
    }
  }

  for (let i = 0; i < candidatesForVision.length && curatedIndices.length < Math.min(5, candidatesForVision.length); i++) {
    if (!curatedIndices.includes(i)) curatedIndices.push(i);
  }

  // Pad to 5 if fewer than 5 unique images downloaded so the 5-slot grid stays intact
  const selectedImages: CuratedMoodboardImage[] = [];
  for (let slotIdx = 0; slotIdx < 5; slotIdx++) {
    const srcIdx = curatedIndices[slotIdx % curatedIndices.length];
    const picked = candidatesForVision[srcIdx];
    const slotDef = SLOT_DEFS[slotIdx];
    selectedImages.push({
      slot: slotDef.slot,
      label: slotDef.label,
      pinUrl: picked.pinUrl,
      imageUrl: picked.imageUrl,
      dataUrl: picked.dataUrl,
      title: picked.title,
    });
  }

  return {
    plan,
    images: selectedImages,
    searchedCount: pinCandidates.length,
    downloadedCount: uniqueImages.length,
    curationModel,
  };
}
