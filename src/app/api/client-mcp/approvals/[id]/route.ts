import { NextResponse } from "next/server";
import { z } from "zod";
import { getActiveProfile } from "@/lib/auth";
import { decideApprovalForProfile } from "@/lib/client-mcp";

export const dynamic = "force-dynamic";

const decideSchema = z.object({
  approved: z.boolean(),
});

export async function POST(
  req: Request,
  ctx: { params: Promise<{ id: string }> },
) {
  const profile = await getActiveProfile();
  if (!profile) {
    return NextResponse.json({ ok: false, error: "Sesi belum aktif." }, { status: 401 });
  }
  const { id } = await ctx.params;
  const body = await req.json().catch(() => ({}));
  const parsed = decideSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ ok: false, error: "Keputusan tidak valid." }, { status: 400 });
  }
  const decided = decideApprovalForProfile(id, profile.id, parsed.data.approved);
  if (!decided) {
    return NextResponse.json(
      { ok: false, error: "Permintaan persetujuan sudah kedaluwarsa atau bukan milik profil ini." },
      { status: 404 },
    );
  }
  return NextResponse.json({ ok: true, approval: decided });
}
