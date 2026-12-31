import { NextResponse } from "next/server";
import { z } from "zod";
import { getActiveProfile } from "@/lib/auth";
import { deleteAiSession, getAiSessionDetail, renameAiSession, setAiSessionActiveProject } from "@/lib/sqlite";
import { isValidProjectId } from "@/lib/format";
import { getProjectById } from "@/lib/store";

export const dynamic = "force-dynamic";

const patchSchema = z.object({
  title: z.string().trim().min(1).max(80).optional(),
  activeProjectId: z.string().trim().max(80).nullable().optional(),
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
  if (!parsed.success || (parsed.data.title === undefined && parsed.data.activeProjectId === undefined)) {
    return NextResponse.json({ ok: false, error: "Data pembaruan sesi tidak valid." }, { status: 400 });
  }
  let normalizedProjectId: string | null | undefined = parsed.data.activeProjectId;
  if (normalizedProjectId !== undefined) {
    if (normalizedProjectId === "" || normalizedProjectId === null) {
      normalizedProjectId = null;
    } else if (!isValidProjectId(normalizedProjectId)) {
      return NextResponse.json({ ok: false, error: "ID proyek tidak valid." }, { status: 400 });
    } else if (!(await getProjectById(normalizedProjectId))) {
      return NextResponse.json({ ok: false, error: "Proyek tidak ditemukan." }, { status: 404 });
    }
  }
  let updated = false;
  if (parsed.data.title !== undefined) {
    updated = renameAiSession(id, profile.id, parsed.data.title) || updated;
  }
  if (normalizedProjectId !== undefined) {
    updated = setAiSessionActiveProject(id, profile.id, normalizedProjectId) || updated;
  }
  if (!updated) {
    return NextResponse.json({ ok: false, error: "Sesi tidak ditemukan." }, { status: 404 });
  }
  return NextResponse.json({ ok: true, activeProjectId: normalizedProjectId });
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
