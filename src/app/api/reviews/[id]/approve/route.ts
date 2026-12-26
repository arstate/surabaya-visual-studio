import { NextResponse } from "next/server";
import { z } from "zod";
import { readStore, withStoreLock, writeStore } from "@/lib/store";
import { getActiveProfile, isPrivilegedRole } from "@/lib/auth";
import { hasRole } from "@/lib/roles";
import { isValidProjectId } from "@/lib/format";

export const dynamic = "force-dynamic";

const approveSchema = z.object({
  approver: z.string().trim().min(2, "Nama penilai minimal 2 karakter.").max(80).optional(),
  action: z.enum(["acc", "revisi"]).default("acc"),
});

export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await context.params;
    if (!isValidProjectId(id)) {
      return NextResponse.json({ ok: false, error: "ID proyek tidak valid." }, { status: 400 });
    }
    const body = await req.json();
    const parsed = approveSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { ok: false, error: parsed.error.issues[0]?.message || "Input tidak valid." },
        { status: 400 },
      );
    }

    const activeProfile = await getActiveProfile();
    if (!activeProfile) {
      return NextResponse.json(
        { ok: false, error: "Silakan masuk ke profil terlebih dahulu untuk memberi keputusan." },
        { status: 401 },
      );
    }
    const approverName = activeProfile.name;

    if (
      parsed.data.action === "acc" &&
      !hasRole(activeProfile.roles ?? activeProfile.role, "Reviewer / Atasan")
    ) {
      return NextResponse.json(
        {
          ok: false,
          error: "Hanya profil dengan peran Reviewer / Atasan yang dapat memberi ACC akhir.",
        },
        { status: 403 },
      );
    }

    const out = await withStoreLock(async () => {
      const store = await readStore();
      const target = store.projects.find((p) => p.id === id);
      if (!target) return "not_found" as const;
      if (parsed.data.action === "acc" && target.picId && target.picId === activeProfile.id) {
        return "self_approve" as const;
      }
      if (parsed.data.action === "revisi" && target.status === "acc" && !isPrivilegedRole(activeProfile.role)) {
        return "forbidden_revoke" as const;
      }
      if (parsed.data.action === "revisi" && target.status !== "acc") {
        const isOwner = Boolean(target.picId && target.picId === activeProfile.id);
        if (!isOwner && !isPrivilegedRole(activeProfile.role)) {
          return "forbidden_revisi" as const;
        }
      }
      const now = new Date().toISOString();
      if (parsed.data.action === "acc") {
        target.status = "acc";
        target.approvedBy = approverName;
        target.approvedById = activeProfile?.id;
        target.approvedByAvatar = activeProfile?.avatarPath || "";
        target.approvedAt = now;
      } else {
        target.status = "revisi";
        delete target.approvedBy;
        delete target.approvedById;
        delete target.approvedByAvatar;
        delete target.approvedAt;
      }
      target.updatedAt = now;
      await writeStore(store);
      return target;
    });
    if (out === "not_found") {
      return NextResponse.json({ ok: false, error: "Ruang review tidak ditemukan." }, { status: 404 });
    }
    if (out === "self_approve") {
      return NextResponse.json(
        { ok: false, error: "Pembuat proyek tidak dapat memberi ACC untuk karyanya sendiri." },
        { status: 403 },
      );
    }
    if (out === "forbidden_revoke") {
      return NextResponse.json(
        { ok: false, error: "Hanya Admin IKP atau Reviewer / Atasan yang dapat mencabut status ACC." },
        { status: 403 },
      );
    }
    if (out === "forbidden_revisi") {
      return NextResponse.json(
        { ok: false, error: "Anda tidak memiliki izin mengubah status proyek ini." },
        { status: 403 },
      );
    }
    return NextResponse.json({ ok: true, project: out });
  } catch {
    return NextResponse.json({ ok: false, error: "Gagal menyimpan keputusan." }, { status: 500 });
  }
}
