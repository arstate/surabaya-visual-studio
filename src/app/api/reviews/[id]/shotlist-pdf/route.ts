import { NextResponse } from "next/server";
import { getActiveProfile } from "@/lib/auth";
import { isValidProjectId } from "@/lib/format";
import { renderShotlistPdfBuffer } from "@/lib/shotlist-pdf";
import { listStoryboardScenes } from "@/lib/sqlite";
import { getProjectById } from "@/lib/store";

export const dynamic = "force-dynamic";

const pdfRateBucket = new Map<string, number[]>();

function checkPdfRateLimit(profileId: string): boolean {
  const now = Date.now();
  for (const [k, v] of pdfRateBucket) {
    const alive = v.filter((t) => now - t < 60_000);
    if (alive.length === 0) pdfRateBucket.delete(k);
    else pdfRateBucket.set(k, alive);
  }
  const hits = pdfRateBucket.get(profileId) ?? [];
  if (hits.length >= 10) return false;
  hits.push(now);
  pdfRateBucket.set(profileId, hits);
  return true;
}

export async function POST(
  _req: Request,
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
    if (!checkPdfRateLimit(activeProfile.id)) {
      return NextResponse.json(
        { ok: false, error: "Batas unduh PDF sementara tercapai (maks 10/menit)." },
        { status: 429 },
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

    const scenes = listStoryboardScenes(id).filter((s) => s.kind !== "pdf");
    const pdfBuffer = await renderShotlistPdfBuffer({
      project,
      profile: activeProfile,
      scenes,
    });
    const safeCode = project.code.toLowerCase().replace(/[^a-z0-9-]+/g, "-") || "proyek";

    return new NextResponse(new Uint8Array(pdfBuffer), {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="shotlist-${safeCode}.pdf"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (err) {
    console.error("[shotlist-pdf] error:", err);
    return NextResponse.json(
      { ok: false, error: "Gagal merender PDF shotlist." },
      { status: 500 },
    );
  }
}
