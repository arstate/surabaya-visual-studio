import { NextResponse } from "next/server";
import { z } from "zod";
import { getActiveProfile } from "@/lib/auth";
import { askLocalAiJson } from "@/lib/ai";

export const dynamic = "force-dynamic";

const freshIdeaSchema = z.object({
  topic: z.string().trim().max(120).optional(),
  references: z
    .array(
      z.object({
        accountLabel: z.string().max(60),
        title: z.string().max(200),
        caption: z.string().max(1200).optional(),
        mediaType: z.enum(["reel", "carousel", "photo"]),
      }),
    )
    .min(1)
    .max(6),
});

export interface FreshIdeaItem {
  id: string;
  title: string;
  format: "Carousel 4:5" | "Reels 9:16" | "Poster 4:5";
  hook: string;
  angle: string;
  cta: string;
  briefSeed: string;
}

function buildFallbackFreshIdeas(
  refs: z.infer<typeof freshIdeaSchema>["references"],
  topic?: string,
): FreshIdeaItem[] {
  const lead = refs[0];
  const baseTopic = topic?.trim() || lead.title.slice(0, 70);
  return [
    {
      id: `idea-1-${Date.now()}`,
      title: `Sudut Layanan Warga: ${baseTopic}`,
      format: "Carousel 4:5",
      hook: `Yang perlu warga Surabaya tahu soal ${baseTopic} dalam 5 slide singkat.`,
      angle: `Adaptasi gaya visual ${lead.accountLabel} menjadi alur informasi resmi Pemkot Surabaya yang ringkas dan mudah disimpan.`,
      cta: "Simpan postingan ini dan bagikan ke keluarga di Surabaya.",
      briefSeed: `Buat Carousel 4:5 informatif @surabaya tentang "${baseTopic}" terinspirasi dari ${lead.accountLabel} (${lead.title}). Fokus pada info praktis untuk warga.`,
    },
    {
      id: `idea-2-${Date.now()}`,
      title: `Reels POV Lapangan: ${baseTopic}`,
      format: "Reels 9:16",
      hook: "3 detik pertama langsung visual lokasi nyata + teks besar di safe-zone tengah.",
      angle: `Ambil tempo cepat ala ${lead.accountLabel}, lalu tutup dengan fakta resmi atau jadwal layanan Pemkot.`,
      cta: "Cek info lengkapnya di komentar atau kanal resmi @surabaya.",
      briefSeed: `Buat Reels 9:16 berdurasi 25-30 detik @surabaya mengangkat "${baseTopic}" dengan opening POV lapangan terinspirasi ${lead.accountLabel}.`,
    },
    {
      id: `idea-3-${Date.now()}`,
      title: `Fakta Cepat & Panduan: ${baseTopic}`,
      format: "Poster 4:5",
      hook: "1 judul tegas di atas, 3 poin inti di tengah, tanpa teks menumpuk.",
      angle: "Format ringkas siap share di WhatsApp grup warga Surabaya dengan palet warna GSM #BanggaSurabaya.",
      cta: "Tulis pertanyaanmu di kolom komentar biar tim bantu arahkan.",
      briefSeed: `Buat Poster 4:5 ringkas @surabaya merangkum poin penting "${baseTopic}" untuk dibagikan warga.`,
    },
  ];
}

export async function POST(req: Request) {
  const activeProfile = await getActiveProfile();
  if (!activeProfile) {
    return NextResponse.json({ ok: false, error: "Silakan masuk ke profil terlebih dahulu." }, { status: 401 });
  }

  const body = await req.json().catch(() => null);
  const parsed = freshIdeaSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ ok: false, error: "Referensi tidak valid." }, { status: 400 });
  }

  const { references, topic } = parsed.data;
  const refsSummary = references
    .map(
      (r, idx) =>
        `${idx + 1}. ${r.accountLabel} [${r.mediaType.toUpperCase()}]: ${r.title}\nCaption: ${(r.caption || "").slice(0, 260)}`,
    )
    .join("\n\n");

  const systemPrompt = `Kamu adalah Content Strategist akun Instagram resmi Pemkot Surabaya (@surabaya).
Tugasmu: meramu 3 ide konten SEGAR (fresh idea) yang diadaptasi dari referensi akun Instagram publik, agar relevan, netral ASN, informatif, dan menarik bagi warga Surabaya.
Jangan pernah meniru mentah-mentah atau menyentuh isu politik/kampanye/partai.
Balas HANYA JSON valid berbentuk array berisi tepat 3 objek dengan field:
- title (string, maks 70 karakter)
- format ("Carousel 4:5" | "Reels 9:16" | "Poster 4:5")
- hook (string, kalimat pembuka 3 detik / slide 1)
- angle (string, sudut pandang visual & cerita khas @surabaya)
- cta (string, ajakan interaksi alami)
- briefSeed (string, ringkasan 1-2 kalimat siap kirim ke form Brief & Slide)`;

  const userPrompt = `${topic ? `Fokus topik: ${topic}\n\n` : ""}Referensi Instagram:\n${refsSummary}`;

  try {
    const ai = await askLocalAiJson<Array<Omit<FreshIdeaItem, "id">>>(
      systemPrompt,
      userPrompt,
      "auto",
      "low",
      { tier: "lite" },
    );

    if (ai && Array.isArray(ai.data) && ai.data.length > 0) {
      const ideas: FreshIdeaItem[] = ai.data.slice(0, 3).map((item, idx) => ({
        id: `idea-ai-${Date.now()}-${idx}`,
        title: String(item.title || `Ide Segar ${idx + 1}`).slice(0, 90),
        format:
          item.format === "Reels 9:16" || item.format === "Poster 4:5"
            ? item.format
            : "Carousel 4:5",
        hook: String(item.hook || "").slice(0, 220),
        angle: String(item.angle || "").slice(0, 320),
        cta: String(item.cta || "").slice(0, 180),
        briefSeed: String(item.briefSeed || item.title || "").slice(0, 400),
      }));
      return NextResponse.json({ ok: true, source: "ai", ideas });
    }
  } catch {
    // Fallback below
  }

  return NextResponse.json({
    ok: true,
    source: "local",
    ideas: buildFallbackFreshIdeas(references, topic),
  });
}
