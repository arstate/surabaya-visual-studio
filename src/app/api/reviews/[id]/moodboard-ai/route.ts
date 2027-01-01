import { NextResponse } from "next/server";
import { z } from "zod";
import { assertCanMutateProject, getActiveProfile } from "@/lib/auth";
import { isValidProjectId } from "@/lib/format";
import { curateAndSaveMoodboardWeb } from "@/lib/moodboard-ai-service";
import { getProjectById } from "@/lib/store";

export const dynamic = "force-dynamic";

const moodboardRateBucket = new Map<string, number[]>();
const activeCurations = new Set<string>();

function checkMoodboardRateLimit(profileId: string): boolean {
  const now = Date.now();
  for (const [k, v] of moodboardRateBucket) {
    const alive = v.filter((t) => now - t < 60_000);
    if (alive.length === 0) moodboardRateBucket.delete(k);
    else moodboardRateBucket.set(k, alive);
  }
  const hits = moodboardRateBucket.get(profileId) ?? [];
  if (hits.length >= 6) return false;
  hits.push(now);
  moodboardRateBucket.set(profileId, hits);
  return true;
}

const requestSchema = z.object({
  prompt: z.string().trim().max(500).optional(),
  targetCount: z.number().int().min(1).max(30).optional(),
  replaceExisting: z.boolean().optional(),
});

export async function POST(
  req: Request,
  ctx: { params: Promise<{ id: string }> },
) {
  try {
    const activeProfile = await getActiveProfile();
    if (!activeProfile) {
      return NextResponse.json(
        { ok: false, error: "Silakan masuk ke akun terlebih dahulu." },
        { status: 401 },
      );
    }

    const { id } = await ctx.params;
    if (!isValidProjectId(id)) {
      return NextResponse.json({ ok: false, error: "ID proyek tidak valid." }, { status: 400 });
    }
    const project = await getProjectById(id);
    if (!project) {
      return NextResponse.json({ ok: false, error: "Proyek tidak ditemukan." }, { status: 404 });
    }

    const authCheck = assertCanMutateProject(project, activeProfile);
    if (!authCheck.ok) {
      return NextResponse.json({ ok: false, error: authCheck.error }, { status: authCheck.status });
    }
    if (!checkMoodboardRateLimit(activeProfile.id)) {
      return NextResponse.json(
        { ok: false, error: "Batas kurasi moodboard sementara tercapai (maks 6/menit)." },
        { status: 429 },
      );
    }

    let rawBody: unknown = {};
    try {
      rawBody = await req.json();
    } catch {
      rawBody = {};
    }
    const parsed = requestSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        { ok: false, error: parsed.error.issues[0]?.message || "Permintaan tidak valid." },
        { status: 400 },
      );
    }

    if (activeCurations.has(activeProfile.id)) {
      return NextResponse.json(
        { ok: false, error: "Kurasi moodboard Anda sedang berjalan. Tunggu sebentar." },
        { status: 429 },
      );
    }
    activeCurations.add(activeProfile.id);
    try {
      const { curated, createdItems, moodboard } = await curateAndSaveMoodboardWeb({
        project,
        profile: activeProfile,
        prompt: parsed.data.prompt,
        targetCount: parsed.data.targetCount,
        replaceExisting: parsed.data.replaceExisting,
        signal: req.signal,
      });

      return NextResponse.json(
        {
          ok: true,
          plan: curated.plan,
          createdCount: createdItems.length,
          moodboard,
          stats: {
            searchedCount: curated.searchedCount,
            downloadedCount: curated.downloadedCount,
            selectedCount: curated.images.length,
            planModel: curated.plan.model,
            curationModel: curated.curationModel,
          },
        },
        { status: 201 },
      );
    } finally {
      activeCurations.delete(activeProfile.id);
    }
  } catch (err) {
    console.error("[moodboard-ai] error:", err);
    return NextResponse.json(
      { ok: false, error: "Gagal mengkurasi Moodboard AI." },
      { status: 500 },
    );
  }
}
