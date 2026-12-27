import "server-only";
import { readFile } from "node:fs/promises";
import path from "node:path";

export type StudioSkillId =
  | "humanizer"
  | "brainstorming"
  | "uji-netralitas"
  | "bedah-draf"
  | "brief-carousel"
  | "performa-feed";

export interface StudioSkillMeta {
  id: StudioSkillId;
  tag: string;
  label: string;
  hint: string;
  linkedAppModule?: "radar" | "brief" | "uji" | "review" | "performa" | "panduan";
}

export const STUDIO_SKILLS: StudioSkillMeta[] = [
  {
    id: "humanizer",
    tag: "@humanizer",
    label: "Humanizer Caption",
    hint: "Haluskan teks AI jadi bahasa @surabaya yang natural & bebas klise",
    linkedAppModule: "brief",
  },
  {
    id: "brainstorming",
    tag: "@brainstorming",
    label: "Brainstorming Konten",
    hint: "3–5 angle konten IG anti-generik + trigger psikologis + hook",
    linkedAppModule: "radar",
  },
  {
    id: "uji-netralitas",
    tag: "@uji-netralitas",
    label: "Uji Netralitas ASN",
    hint: "Audit diksi politik, kata terlarang, dan kepatuhan redaksi Pemkot",
    linkedAppModule: "radar",
  },
  {
    id: "bedah-draf",
    tag: "@bedah-draf",
    label: "Bedah Draf GSM",
    hint: "Audit visual/slide terhadap warna, safe-zone 4:5/9:16, & hierarki GSM v1.0",
    linkedAppModule: "uji",
  },
  {
    id: "brief-carousel",
    tag: "@brief-carousel",
    label: "Susun Brief Slide",
    hint: "Rancang brief & alur slide siap kirim ke modul Brief & Slide",
    linkedAppModule: "brief",
  },
  {
    id: "performa-feed",
    tag: "@performa-feed",
    label: "Bedah Performa Feed",
    hint: "Cari pola pemenang, jam terbaik, & format unggulan @surabaya",
    linkedAppModule: "performa",
  },
];

const SKILL_SET = new Set<string>(STUDIO_SKILLS.map((s) => s.id));

const FALLBACK_INSTRUCTIONS: Record<StudioSkillId, string> = {
  humanizer:
    "Audit dan tulis ulang teks agar terdengar seperti manusia/admin @surabaya asli: hapus klise AI/birokrasi kaku (menyelami, krusial, transformasi, sinergi tanpa isi), variasi panjang kalimat (4-7 kata selang-seling 15-22 kata), pertahankan semua fakta/angka/tautan.",
  brainstorming:
    "Jangan kasih ide klise. Berikan 3-5 angle konten yang kontras satu sama lain, sertakan mekanisme psikologis (curiosity gap, social proof, loss aversion), contoh hook 3 detik / slide 1, dan rekomendasi utama yang paling realistis untuk tim IKP Surabaya.",
  "uji-netralitas":
    "Periksa netralitas ASN & etika komunikasi publik Pemkot Surabaya: pastikan bebas kampanye/afiliasi politik praktis, bebas klaim berlebih tanpa data, bebas kata terlarang studio, dan tetap ramah warga.",
  "bedah-draf":
    "Evaluasi draf poster/carousel/reels berdasarkan GSM v1.0 #BanggaSurabaya: safe-zone 4:5 (Y:135-1215) & 9:16 (Y:300-1400), kontras tipografi, kepadatan teks slide 1, dan penempatan logo/tagar.",
  "brief-carousel":
    "Susun brief terstruktur per slide (Slide 1 Hook <=8 kata, Slide 2-4 Inti/Data, Slide akhir CTA layanan Pemkot), lengkap dengan arahan visual & caption siap kirim ke modul Brief & Slide.",
  "performa-feed":
    "Bandingkan performa nyata @surabaya (likes, komentar, format Reels vs Carousel vs Foto, jam tayang) lalu simpulkan pola yang wajib diulang dan format yang perlu dikurangi.",
};

const filePromptCache = new Map<string, string>();

async function readLocalSkillSnippet(relPath: string, maxChars = 1600): Promise<string> {
  if (filePromptCache.has(relPath)) return filePromptCache.get(relPath)!;
  try {
    const abs = path.join("/home/arya/.agents/skills", relPath);
    const raw = await readFile(abs, "utf8");
    const clean = raw
      .replace(/^---[\s\S]*?---\s*/, "")
      .replace(/\n{3,}/g, "\n\n")
      .trim()
      .slice(0, maxChars);
    filePromptCache.set(relPath, clean);
    return clean;
  } catch {
    return "";
  }
}

export function extractMentionedSkills(text: string, explicitSkillIds?: string[]): StudioSkillId[] {
  const found = new Set<StudioSkillId>();
  for (const id of explicitSkillIds ?? []) {
    if (SKILL_SET.has(id)) found.add(id as StudioSkillId);
  }
  const matches = text.match(/@([a-z0-9-]+)/gi) ?? [];
  for (const m of matches) {
    const slug = m.slice(1).toLowerCase();
    if (SKILL_SET.has(slug)) found.add(slug as StudioSkillId);
  }
  return Array.from(found);
}

export async function buildSkillSystemDirectives(skillIds: StudioSkillId[]): Promise<string> {
  if (skillIds.length === 0) return "";
  const blocks: string[] = [];

  for (const id of skillIds.slice(0, 3)) {
    const meta = STUDIO_SKILLS.find((s) => s.id === id);
    let extra = "";
    if (id === "humanizer") {
      extra = await readLocalSkillSnippet("humanizer/SKILL.md", 1400);
    } else if (id === "brainstorming") {
      extra = await readLocalSkillSnippet("brainstorming/SKILL.md", 1400);
    }
    blocks.push(
      `[SKILL AKTIF: ${meta?.tag ?? `@${id}`} — ${meta?.label ?? id}]\n` +
        `Mandat utama: ${FALLBACK_INSTRUCTIONS[id]}` +
        (extra ? `\nPanduan referensi ringkas:\n${extra}` : ""),
    );
  }

  return (
    "USER MEMANGGIL SKILL KHUSUS BERIKUT — WAJIB IKUTI POLA KERJANYA:\n" +
    blocks.join("\n\n")
  );
}
