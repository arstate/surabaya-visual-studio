import { NextResponse } from "next/server";
import { z } from "zod";
import { getActiveProfile } from "@/lib/auth";
import { ALLOWED_MODULES, clearUiCommands, getUiCommandsSince, pushUiCommand } from "@/lib/ui-control";

export const dynamic = "force-dynamic";

const postSchema = z.object({
  action: z.enum(["navigate", "open_settings", "close_settings", "seed_brief", "sync_feed"]),
  target: z.enum(ALLOWED_MODULES as [string, ...string[]]).optional(),
  payload: z.string().max(1200).optional(),
});

export async function GET(req: Request) {
  const activeProfile = await getActiveProfile();
  if (!activeProfile) {
    return NextResponse.json({ ok: false, error: "Belum masuk ke profil." }, { status: 401 });
  }
  const { searchParams } = new URL(req.url);
  const since = searchParams.get("since");
  return NextResponse.json({
    ok: true,
    commands: getUiCommandsSince(since, activeProfile.id),
    serverTime: new Date().toISOString(),
  });
}

export async function POST(req: Request) {
  const activeProfile = await getActiveProfile();
  if (!activeProfile) {
    return NextResponse.json({ ok: false, error: "Belum masuk ke profil." }, { status: 401 });
  }
  try {
    const body = await req.json();
    const parsed = postSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { ok: false, error: parsed.error.issues[0]?.message || "Perintah UI tidak valid." },
        { status: 400 },
      );
    }
    const cmd = pushUiCommand(
      {
        action: parsed.data.action,
        target: parsed.data.target as (typeof ALLOWED_MODULES)[number] | undefined,
        payload: parsed.data.payload,
      },
      activeProfile.id,
    );
    return NextResponse.json({ ok: true, command: cmd });
  } catch {
    return NextResponse.json({ ok: false, error: "Gagal memproses perintah UI." }, { status: 400 });
  }
}

export async function DELETE() {
  const activeProfile = await getActiveProfile();
  if (!activeProfile) {
    return NextResponse.json({ ok: false, error: "Belum masuk ke profil." }, { status: 401 });
  }
  clearUiCommands();
  return NextResponse.json({ ok: true });
}
