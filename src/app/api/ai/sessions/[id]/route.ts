import { NextResponse } from "next/server";
import { z } from "zod";
import { getActiveProfile } from "@/lib/auth";
import { deleteAiSession, getAiSessionDetail, renameAiSession } from "@/lib/sqlite";

export const dynamic = "force-dynamic";

const patchSchema = z.object({
  title: z.string().trim().min(1).max(80),
});

export async function GET(
  _req: Request,
  ctx: { params: Promise<{ id: string }> },
) {
  const profile = await getActiveProfile();
  if (!profile) {
    return NextResponse.json({ ok: false, error: "Belum login profil." }, { status: 401 });
  }
  const { id } = await ctx.params;
  const session = getAiSessionDetail(id, profile.id);
  if (!session) {
    return NextResponse.json({ ok: false, error: "Sesi tidak ditemukan." }, { status: 404 });
  }
  return NextResponse.json({ ok: true, session });
}

export async function PATCH(
  req: Request,
  ctx: { params: Promise<{ id: string }> },
) {
  const profile = await getActiveProfile();
  if (!profile) {
    return NextResponse.json({ ok: false, error: "Belum login profil." }, { status: 401 });
  }
  const { id } = await ctx.params;
  const raw = await req.json().catch(() => ({}));
  const parsed = patchSchema.safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json({ ok: false, error: "Judul sesi tidak valid." }, { status: 400 });
  }
  const updated = renameAiSession(id, profile.id, parsed.data.title);
  if (!updated) {
    return NextResponse.json({ ok: false, error: "Sesi tidak ditemukan." }, { status: 404 });
  }
  return NextResponse.json({ ok: true });
}

export async function DELETE(
  _req: Request,
  ctx: { params: Promise<{ id: string }> },
) {
  const profile = await getActiveProfile();
  if (!profile) {
    return NextResponse.json({ ok: false, error: "Belum login profil." }, { status: 401 });
  }
  const { id } = await ctx.params;
  const deleted = deleteAiSession(id, profile.id);
  if (!deleted) {
    return NextResponse.json({ ok: false, error: "Sesi tidak ditemukan." }, { status: 404 });
  }
  return NextResponse.json({ ok: true });
}
