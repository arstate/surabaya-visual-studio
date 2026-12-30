import { NextResponse } from "next/server";
import { z } from "zod";
import { getActiveProfile } from "@/lib/auth";
import { createAiSession, listAiSessions } from "@/lib/sqlite";

export const dynamic = "force-dynamic";

const createSchema = z.object({
  title: z.string().trim().min(1).max(80).optional(),
  model: z.enum(["auto", "gemini-4-hydrogen", "gemini-helium", "gemini-3.8-flash", "gemini-3.5-flash-lite", "offline"]).optional(),
});

export async function GET() {
  const profile = await getActiveProfile();
  if (!profile) {
    return NextResponse.json({ ok: false, error: "Belum login profil." }, { status: 401 });
  }
  const sessions = listAiSessions(profile.id);
  return NextResponse.json({ ok: true, sessions });
}

export async function POST(req: Request) {
  const profile = await getActiveProfile();
  if (!profile) {
    return NextResponse.json({ ok: false, error: "Belum login profil." }, { status: 401 });
  }
  const raw = await req.json().catch(() => ({}));
  const parsed = createSchema.safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json({ ok: false, error: "Data sesi tidak valid." }, { status: 400 });
  }
  const session = createAiSession(
    profile.id,
    parsed.data.title || "Sesi Baru",
    parsed.data.model || "auto",
  );
  return NextResponse.json({ ok: true, session });
}
