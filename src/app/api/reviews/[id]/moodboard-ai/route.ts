import { NextResponse } from "next/server";
import { z } from "zod";
import { getActiveProfile } from "@/lib/auth";
import { isValidProjectId } from "@/lib/format";
import { searchAndCurateMoodboard } from "@/lib/moodboard-search";
import { renderMoodboardPdfToMedia } from "@/lib/moodboard-pdf";
import { insertMoodboardItem, listMoodboardItems } from "@/lib/sqlite";
import { getProjectById } from "@/lib/store";

export const dynamic = "force-dynamic";

const moodboardRateBucket = new Map<string, number[]>();

function checkMoodboardRateLimit(profileId: string): boolean {
  const now = Date.now();
  const hits = (moodboardRateBucket.get(profileId) ?? []).filter((t) => now - t < 60_000);
  if (hits.length >= 6) return false;
  hits.push(now);
  moodboardRateBucket.set(profileId, hits);
  return true;
}

const requestSchema = z.object({
  prompt: z.string().trim().max(500).optional(),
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

    if (!checkMoodboardRateLimit(activeProfile.id)) {
      return NextResponse.json(
        { ok: false, error: "Batas pembuatan moodboard sementara tercapai (maks 6/menit)." },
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

    const curated = await searchAndCurateMoodboard(project, parsed.data.prompt);
    const pdf = await renderMoodboardPdfToMedia({
      project,
      profile: activeProfile,
      plan: curated.plan,
      images: curated.images,
    });

    const sourcesText = curated.images
      .map((img) => `${img.slot}: ${img.pinUrl}`)
      .join("\n");

    const item = insertMoodboardItem(id, {
      kind: "pdf",
      title: `Papan Moodboard — ${project.code}`,
      url: pdf.url,
      note: [
        `${curated.images.length} foto referensi terpilih (dari ${curated.downloadedCount} foto / ${curated.searchedCount} halaman web & Pinterest).`,
        sourcesText,
      ].join("\n"),
      createdById: activeProfile.id,
      createdBy: activeProfile.name,
      createdByAvatar: activeProfile.avatarPath,
    });

    return NextResponse.json(
      {
        ok: true,
        item,
        moodboard: listMoodboardItems(id),
        stats: {
          searchedCount: curated.searchedCount,
          downloadedCount: curated.downloadedCount,
          planModel: curated.plan.model,
          curationModel: curated.curationModel,
        },
      },
      { status: 201 },
    );
  } catch (err) {
    return NextResponse.json(
      {
        ok: false,
        error: err instanceof Error ? err.message : "Gagal membuat Moodboard PDF kurasi AI.",
      },
      { status: 500 },
    );
  }
}
