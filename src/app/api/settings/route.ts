import { NextResponse } from "next/server";
import { z } from "zod";
import { getActiveProfile, isPrivilegedRole } from "@/lib/auth";
import { readStore, updateSettings } from "@/lib/store";

export const dynamic = "force-dynamic";

const schema = z.object({
  forbiddenWords: z.array(z.string().trim().min(1).max(60)).max(80).optional(),
  preferredAiMode: z.enum(["auto", "offline"]).optional(),
  defaultPic: z.string().trim().min(1).max(60).optional(),
  defaultOpd: z.string().trim().min(1).max(100).optional(),
});

export async function GET() {
  const activeProfile = await getActiveProfile();
  if (!activeProfile) {
    return NextResponse.json(
      { ok: false, error: "Silakan masuk ke profil terlebih dahulu." },
      { status: 401 },
    );
  }
  const store = await readStore();
  return NextResponse.json({ ok: true, settings: store.settings });
}

export async function PATCH(req: Request) {
  try {
    const activeProfile = await getActiveProfile();
    if (!activeProfile) {
      return NextResponse.json(
        { ok: false, error: "Silakan masuk ke profil terlebih dahulu." },
        { status: 401 },
      );
    }
    if (!isPrivilegedRole(activeProfile.role)) {
      return NextResponse.json(
        { ok: false, error: "Hanya Admin IKP atau Reviewer / Atasan yang dapat mengubah pengaturan." },
        { status: 403 },
      );
    }
    const body = await req.json();
    const parsed = schema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ ok: false, error: "Pengaturan tidak valid." }, { status: 400 });
    }
    const settings = await updateSettings(parsed.data);
    return NextResponse.json({ ok: true, settings });
  } catch {
    return NextResponse.json({ ok: false, error: "Gagal menyimpan pengaturan." }, { status: 500 });
  }
}
