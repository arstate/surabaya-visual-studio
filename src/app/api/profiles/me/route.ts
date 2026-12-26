import { NextResponse } from "next/server";
import { z } from "zod";
import {
  PROFILE_COOKIE_NAME,
  buildSessionCookieOptions,
  getActiveProfile,
  getActiveRawProfile,
  hashPin,
  isPrivilegedRole,
  signSessionToken,
  verifyPin,
} from "@/lib/auth";
import { updateProfileRow } from "@/lib/sqlite";
import { formatUserRoles, hasRole, isPrivilegedUserRole, parseUserRoles } from "@/lib/roles";
import { readStore, withStoreLock, writeStore } from "@/lib/store";
import type { UserRole } from "@/types/studio";

export const dynamic = "force-dynamic";

const ROLE_ENUM = z.enum(["Magang / Desainer", "Admin IKP", "Reviewer / Atasan"]);

const patchSchema = z.object({
  name: z.string().trim().min(2, "Nama minimal 2 karakter.").max(60).optional(),
  role: ROLE_ENUM.optional(),
  roles: z.array(ROLE_ENUM).min(1, "Pilih minimal 1 peran.").max(3).optional(),
  opd: z.string().trim().min(2).max(100).optional(),
  bio: z.string().trim().max(240).optional(),
  currentPin: z.string().trim().max(32).optional(),
  newPin: z.string().trim().max(32).optional(),
  clearPin: z.boolean().optional(),
});

export async function GET() {
  const profile = await getActiveProfile();
  if (!profile) {
    return NextResponse.json({ ok: false, error: "Belum masuk ke profil." }, { status: 401 });
  }
  return NextResponse.json({ ok: true, profile });
}

export async function PATCH(req: Request) {
  try {
    const raw = await getActiveRawProfile();
    if (!raw) {
      return NextResponse.json({ ok: false, error: "Silakan masuk ke profil terlebih dahulu." }, { status: 401 });
    }
    const body = await req.json();
    const parsed = patchSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { ok: false, error: parsed.error.issues[0]?.message || "Perubahan profil tidak valid." },
        { status: 400 },
      );
    }

    let nextPinHash: string | undefined = undefined;
    if (parsed.data.clearPin) {
      if (isPrivilegedRole(raw.role)) {
        return NextResponse.json(
          { ok: false, error: "Akun Admin IKP dan Reviewer / Atasan wajib tetap memiliki PIN." },
          { status: 403 },
        );
      }
      if (raw.pin_hash && !verifyPin(parsed.data.currentPin || "", raw.pin_hash)) {
        return NextResponse.json({ ok: false, error: "PIN saat ini salah." }, { status: 401 });
      }
      nextPinHash = "";
    } else if (parsed.data.newPin !== undefined && parsed.data.newPin.length > 0) {
      if (raw.pin_hash && !verifyPin(parsed.data.currentPin || "", raw.pin_hash)) {
        return NextResponse.json({ ok: false, error: "PIN saat ini salah." }, { status: 401 });
      }
      if (parsed.data.newPin.length < 4) {
        return NextResponse.json(
          { ok: false, error: "PIN / password baru minimal 4 karakter." },
          { status: 400 },
        );
      }
      nextPinHash = hashPin(parsed.data.newPin);
    }

    // Block self-escalation to privileged roles (Reviewer / Atasan or Admin IKP)
    const currentRoles = parseUserRoles(raw.role);
    const requestedRoles: UserRole[] | undefined = parsed.data.roles
      ? parseUserRoles(parsed.data.roles)
      : parsed.data.role
        ? [parsed.data.role as UserRole]
        : undefined;
    if (requestedRoles) {
      const addingReviewer =
        requestedRoles.includes("Reviewer / Atasan") && !hasRole(currentRoles, "Reviewer / Atasan");
      const addingAdmin =
        requestedRoles.includes("Admin IKP") && !isPrivilegedUserRole(currentRoles);
      if (addingReviewer || addingAdmin) {
        return NextResponse.json(
          {
            ok: false,
            error: "Tidak dapat menambahkan peran Admin IKP atau Reviewer / Atasan secara mandiri.",
          },
          { status: 403 },
        );
      }
      if (isPrivilegedUserRole(currentRoles) && !isPrivilegedUserRole(requestedRoles)) {
        // Allowed to step down intentionally
      }
    }

    const updated = updateProfileRow(raw.id, {
      name: parsed.data.name,
      role: requestedRoles,
      opd: parsed.data.opd,
      bio: parsed.data.bio,
      pinHash: nextPinHash,
    });
    if (!updated) {
      return NextResponse.json({ ok: false, error: "Profil tidak ditemukan." }, { status: 404 });
    }

    // Keep author metadata synchronized across existing comments & approvals linked to this profile
    await withStoreLock(async () => {
      const store = await readStore();
      let dirty = false;
      for (const proj of store.projects) {
        if (proj.picId === updated.id && proj.pic !== updated.name) {
          proj.pic = updated.name;
          dirty = true;
        }
        if (proj.approvedById === updated.id) {
          if (proj.approvedBy !== updated.name || proj.approvedByAvatar !== updated.avatarPath) {
            proj.approvedBy = updated.name;
            proj.approvedByAvatar = updated.avatarPath;
            dirty = true;
          }
        }
        for (const c of proj.comments) {
          if (c.authorId === updated.id) {
            const roleLabel = formatUserRoles(updated.roles ?? updated.role);
            if (
              c.author !== updated.name ||
              c.authorRole !== roleLabel ||
              c.authorAvatar !== updated.avatarPath
            ) {
              c.author = updated.name;
              c.authorRole = roleLabel;
              c.authorAvatar = updated.avatarPath;
              dirty = true;
            }
          }
        }
      }
      if (dirty) await writeStore(store);
    });

    const res = NextResponse.json({ ok: true, profile: updated });
    if (nextPinHash !== undefined) {
      res.cookies.set(
        PROFILE_COOKIE_NAME,
        signSessionToken(updated.id, nextPinHash),
        buildSessionCookieOptions(req),
      );
    }
    return res;
  } catch {
    return NextResponse.json({ ok: false, error: "Gagal menyimpan profil." }, { status: 500 });
  }
}
