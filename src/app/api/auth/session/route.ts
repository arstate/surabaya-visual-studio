import { NextResponse } from "next/server";
import { z } from "zod";
import { getPublicProfileById, getRawProfileById, getRawProfileByUsername } from "@/lib/sqlite";
import {
  PROFILE_COOKIE_NAME,
  buildSessionCookieOptions,
  clearLoginFailure,
  getActiveProfile,
  getLoginThrottleKey,
  isLoginRateLimited,
  recordLoginFailure,
  signSessionToken,
  verifyPin,
} from "@/lib/auth";

export const dynamic = "force-dynamic";

const loginSchema = z.object({
  profileId: z.string().trim().optional(),
  username: z.string().trim().optional(),
  pin: z.string().trim().max(32).optional().default(""),
});

export async function GET() {
  const activeProfile = await getActiveProfile();
  return NextResponse.json({ ok: true, activeProfile });
}

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const parsed = loginSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ ok: false, error: "Data masuk tidak valid." }, { status: 400 });
    }

    const identifier = parsed.data.profileId || parsed.data.username || "unknown";
    const throttleKey = getLoginThrottleKey(req, identifier);
    if (isLoginRateLimited(throttleKey)) {
      return NextResponse.json(
        { ok: false, error: "Terlalu banyak percobaan gagal. Coba lagi dalam 10 menit." },
        { status: 429 },
      );
    }

    const raw = parsed.data.profileId
      ? getRawProfileById(parsed.data.profileId)
      : parsed.data.username
        ? getRawProfileByUsername(parsed.data.username)
        : null;

    if (!raw) {
      recordLoginFailure(throttleKey);
      return NextResponse.json({ ok: false, error: "Username atau password salah." }, { status: 401 });
    }

  if (!raw.pin_hash) {
      recordLoginFailure(throttleKey);
      return NextResponse.json(
        { ok: false, needPin: true, error: "Akun ini wajib mengatur password terlebih dahulu." },
        { status: 403 },
      );
    }

    if (!parsed.data.pin || !verifyPin(parsed.data.pin, raw.pin_hash)) {
      recordLoginFailure(throttleKey);
      return NextResponse.json(
        { ok: false, needPin: true, error: "Username atau password salah." },
        { status: 401 },
      );
    }

    clearLoginFailure(throttleKey);
    const profile = getPublicProfileById(raw.id);
    const res = NextResponse.json({ ok: true, profile });
    res.cookies.set(PROFILE_COOKIE_NAME, signSessionToken(raw.id, raw.pin_hash), buildSessionCookieOptions(req));
    return res;
  } catch {
    return NextResponse.json({ ok: false, error: "Gagal masuk ke profil." }, { status: 500 });
  }
}

export async function DELETE(req: Request) {
  const res = NextResponse.json({ ok: true });
  res.cookies.set(PROFILE_COOKIE_NAME, "", {
    ...buildSessionCookieOptions(req),
    maxAge: 0,
  });
  return res;
}
