import { NextResponse } from "next/server";
import { z } from "zod";
import { listProfiles, getRawProfileByUsername, insertProfile } from "@/lib/sqlite";
import { getActiveProfile, hashPin, signSessionToken, PROFILE_COOKIE_NAME, buildSessionCookieOptions } from "@/lib/auth";
import type { UserRole } from "@/types/studio";

export const dynamic = "force-dynamic";

const ROLE_ENUM = z.enum(["Magang / Desainer", "Admin IKP", "Reviewer / Atasan"]);

const registerSchema = z.object({
  username: z
    .string()
    .trim()
    .toLowerCase()
    .min(3, "Username minimal 3 karakter.")
    .max(32)
    .regex(/^[a-z0-9._-]+$/, "Username hanya boleh huruf kecil, angka, titik, garis bawah, atau strip."),
  name: z.string().trim().min(2, "Nama minimal 2 karakter.").max(60),
  role: ROLE_ENUM.default("Magang / Desainer"),
  opd: z.string().trim().min(2).max(100).default("Bidang IKP Diskominfo Surabaya"),
  bio: z.string().trim().max(240).default(""),
  pin: z.string().trim().max(32).optional().default(""),
});

export async function GET() {
  const [profiles, activeProfile] = await Promise.all([
    Promise.resolve(listProfiles()),
    getActiveProfile(),
  ]);
  return NextResponse.json({ ok: true, profiles, activeProfile });
}

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const parsed = registerSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { ok: false, error: parsed.error.issues[0]?.message || "Data profil tidak valid." },
        { status: 400 },
      );
    }

    const exists = getRawProfileByUsername(parsed.data.username);
    if (exists) {
      return NextResponse.json(
        { ok: false, error: "Username sudah dipakai. Gunakan username lain." },
        { status: 409 },
      );
    }

    // Block self-registration as elevated roles (Reviewer / Atasan or Admin IKP)
    const requestedRole = parsed.data.role as UserRole;
    if (requestedRole !== "Magang / Desainer") {
      return NextResponse.json(
        {
          ok: false,
          error: "Pendaftaran mandiri hanya diizinkan untuk peran Magang / Desainer.",
        },
        { status: 403 },
      );
    }

    const pin = parsed.data.pin || "";
    if (pin.length < 4) {
      return NextResponse.json(
        { ok: false, error: "Password wajib diisi minimal 4 karakter." },
        { status: 400 },
      );
    }

    const id = `usr-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
    const pinHash = pin ? hashPin(pin) : "";
    const profile = insertProfile({
      id,
      username: parsed.data.username,
      name: parsed.data.name,
      role: "Magang / Desainer",
      opd: parsed.data.opd,
      bio: parsed.data.bio,
      pinHash,
    });

    const res = NextResponse.json({ ok: true, profile }, { status: 201 });
    res.cookies.set(PROFILE_COOKIE_NAME, signSessionToken(profile.id, pinHash), buildSessionCookieOptions(req));
    return res;
  } catch {
    return NextResponse.json({ ok: false, error: "Gagal membuat profil baru." }, { status: 500 });
  }
}
