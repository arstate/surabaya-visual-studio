import { NextResponse } from "next/server";
import { z } from "zod";
import { askLocalAiJson } from "@/lib/ai";
import { getActiveProfile } from "@/lib/auth";
import { buildLocalIdeaTest } from "@/lib/heuristics";
import { fetchSurabayaAllFeeds } from "@/lib/meta-ig";
import { readStore } from "@/lib/store";
import type { IdeaTestResult } from "@/types/studio";

export const dynamic = "force-dynamic";

const schema = z.object({
  idea: z.string().trim().min(8, "Tulis ide konten minimal 8 karakter.").max(600),
});

export async function POST(req: Request) {
  const activeProfile = await getActiveProfile();
  if (!activeProfile) {
    return NextResponse.json(
      { ok: false, error: "Silakan masuk ke profil terlebih dahulu untuk menguji ide dengan AI." },
      { status: 401 },
    );
  }
  try {
    const body = await req.json();
    const parsed = schema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { ok: false, error: parsed.error.issues[0]?.message || "Ide tidak valid." },
        { status: 400 },
      );
    }
    const [store, feed] = await Promise.all([
      readStore(),
      fetchSurabayaAllFeeds({ limit: 200 }),
    ]);
    const fallback = buildLocalIdeaTest(parsed.data.idea, feed.posts);

    const refs = fallback.similarPosts
      .map((p) => `- ${p.title} (${p.mediaType}, ${p.likes} suka, ${p.comments} komentar)`)
      .join("\n");
    const sys = [
      "Anda perencana konten kreatif Bidang IKP Diskominfo Surabaya untuk akun @surabaya.",
      "Nilai kelayakan ide konten terhadap audiens warga Surabaya dan netralitas ASN.",
      "Balas HANYA JSON valid tanpa markdown fence, tanpa emoji.",
      'Skema: {"score":0-100,"verdict":"LAYAK GAS"|"PERLU DIPERTAJAM"|"KURANG MASUK","reason":"","recommendedFormat":"","hooks":[{"title":"Opsi Hook A (3 Detik)","copy":"","tone":"mint"},{"title":"Opsi Hook B (3 Detik)","copy":"","tone":"yellow"}]}.',
    ].join(" ");
    const user = `Ide konten: ${parsed.data.idea}\nArsip mirip @surabaya:\n${refs}`;

    const aiRes = await askLocalAiJson<Partial<IdeaTestResult>>(
      sys,
      user,
      store.settings.preferredAiMode,
      "low",
      { tier: "lite" },
    );

    if (aiRes?.data?.hooks && Array.isArray(aiRes.data.hooks) && aiRes.data.hooks.length >= 2) {
      const lockedPolitical = fallback.isPolitical;
      const merged: IdeaTestResult = {
        ...fallback,
        source: "ai",
        model: aiRes.model,
        isPolitical: lockedPolitical,
        score: lockedPolitical
          ? Math.min(fallback.score, 40)
          : typeof aiRes.data.score === "number"
            ? Math.max(0, Math.min(100, Math.round(aiRes.data.score)))
            : fallback.score,
        verdict: lockedPolitical
          ? "KURANG MASUK"
          : aiRes.data.verdict === "LAYAK GAS" ||
              aiRes.data.verdict === "PERLU DIPERTAJAM" ||
              aiRes.data.verdict === "KURANG MASUK"
            ? aiRes.data.verdict
            : fallback.verdict,
        reason: lockedPolitical
          ? fallback.reason
          : String(aiRes.data.reason || fallback.reason).slice(0, 260),
        recommendedFormat: String(aiRes.data.recommendedFormat || fallback.recommendedFormat).slice(0, 80),
        hooks: aiRes.data.hooks.slice(0, 2).map((h, idx) => ({
          title: String(h.title || fallback.hooks[idx].title).slice(0, 48),
          copy: String(h.copy || fallback.hooks[idx].copy).slice(0, 180),
          tone: idx === 0 ? "mint" : "yellow",
        })),
      };
      return NextResponse.json({ ok: true, result: merged });
    }

    return NextResponse.json({ ok: true, result: fallback });
  } catch {
    return NextResponse.json({ ok: false, error: "Gagal menilai ide." }, { status: 500 });
  }
}
