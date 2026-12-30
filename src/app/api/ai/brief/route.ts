import { NextResponse } from "next/server";
import { z } from "zod";
import { askLocalAiJson } from "@/lib/ai";
import { getActiveProfile } from "@/lib/auth";
import { buildLocalBrief } from "@/lib/heuristics";
import { readStore } from "@/lib/store";
import type { BriefGenerationResult } from "@/types/studio";

export const dynamic = "force-dynamic";

const briefSchema = z.object({
  rawText: z.string().trim().min(10, "Isi rilis pers minimal 10 karakter.").max(4000),
  format: z.enum(["4:5", "9:16"]).default("4:5"),
  contentType: z.enum(["A", "B", "C", "D", "E", "F", "G"]).default("A"),
});

export async function POST(req: Request) {
  const activeProfile = await getActiveProfile();
  if (!activeProfile) {
    return NextResponse.json(
      { ok: false, error: "Silakan masuk ke profil terlebih dahulu untuk memakai AI Brief." },
      { status: 401 },
    );
  }
  try {
    const body = await req.json();
    const parsed = briefSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { ok: false, error: parsed.error.issues[0]?.message || "Input tidak valid." },
        { status: 400 },
      );
    }

    const store = await readStore();
    const { rawText, format, contentType } = parsed.data;
    const fallback = buildLocalBrief(rawText, format, contentType, store.settings.forbiddenWords);

    const sys = [
      "Anda editor senior Bidang IKP Diskominfo Kota Surabaya untuk akun Instagram resmi @surabaya.",
      "Balas HANYA JSON valid tanpa markdown fence, bahasa Indonesia santai-profesional khas Surabaya (tanpa emoji, tanpa kata politik partisan).",
      "Skema JSON wajib:",
      `{"overallStatus":"LOLOS"|"PERLU REVISI RINGAN"|"TAHAN — ESKALASI ATASAN","score":0-100,"slides":[{"index":1,"eyebrow":"","headline":"","subheadline":"","body":"","footer":"","tone":"red"|"cream"|"mint"|"yellow"|"dark","wordCount":18}],"caption":"","hashtags":["#BanggaSurabaya","#Surabaya"],"waBrief":""}`,
      "Buat tepat 5 slide. Maksimal 25 kata per headline+subheadline. Jangan pakai garis miring ganda.",
    ].join(" ");

    const user = `Format: ${format}. Tipe konten: ${contentType}. Teks rilis pers:\n${rawText}`;
    const aiRes = await askLocalAiJson<Partial<BriefGenerationResult>>(
      sys,
      user,
      store.settings.preferredAiMode,
      "medium",
      { tier: "balanced" },
    );

    if (aiRes?.data?.slides && Array.isArray(aiRes.data.slides) && aiRes.data.slides.length === 5) {
      const mergedSlides = aiRes.data.slides.map((s, idx) => ({
        index: idx + 1,
        eyebrow: String(s.eyebrow || fallback.slides[idx].eyebrow).slice(0, 36),
        headline: String(s.headline || fallback.slides[idx].headline).slice(0, 64),
        subheadline: String(s.subheadline || fallback.slides[idx].subheadline).slice(0, 96),
        body: String(s.body || fallback.slides[idx].body).slice(0, 140),
        footer: String(s.footer || fallback.slides[idx].footer).slice(0, 48),
        tone: (["red", "cream", "mint", "yellow", "dark"].includes(String(s.tone))
          ? s.tone
          : fallback.slides[idx].tone) as BriefGenerationResult["slides"][number]["tone"],
        wordCount: `${s.headline || ""} ${s.subheadline || ""}`.trim().split(/\s+/).filter(Boolean).length,
      }));

      const result: BriefGenerationResult = {
        ...fallback,
        source: "ai",
        model: aiRes.model,
        overallStatus: fallback.overallStatus === "TAHAN — ESKALASI ATASAN"
          ? "TAHAN — ESKALASI ATASAN"
          : (aiRes.data.overallStatus || fallback.overallStatus),
        score:
          fallback.overallStatus === "TAHAN — ESKALASI ATASAN"
            ? Math.min(fallback.score, typeof aiRes.data.score === "number" ? Math.round(aiRes.data.score) : fallback.score)
            : typeof aiRes.data.score === "number"
              ? Math.max(0, Math.min(100, Math.round(aiRes.data.score)))
              : fallback.score,
        slides: mergedSlides,
        caption: String(aiRes.data.caption || fallback.caption).slice(0, 1800),
        hashtags: Array.isArray(aiRes.data.hashtags) && aiRes.data.hashtags.length > 0
          ? aiRes.data.hashtags.slice(0, 5).map((h) => String(h).slice(0, 48))
          : fallback.hashtags,
        waBrief: String(aiRes.data.waBrief || fallback.waBrief).slice(0, 2400),
      };
      return NextResponse.json({ ok: true, result });
    }

    return NextResponse.json({ ok: true, result: fallback });
  } catch {
    return NextResponse.json({ ok: false, error: "Gagal memproses brief." }, { status: 500 });
  }
}
