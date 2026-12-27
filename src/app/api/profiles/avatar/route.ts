import { mkdirSync, unlinkSync, writeFileSync } from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { getActiveRawProfile } from "@/lib/auth";
import { sniffImageExt } from "@/lib/file-magic";
import { updateProfileRow } from "@/lib/sqlite";
import { readStore, withStoreLock, writeStore } from "@/lib/store";

export const dynamic = "force-dynamic";

const AVATAR_DIR = path.join(process.cwd(), "data", "avatars");
const MAX_BYTES = 2 * 1024 * 1024; // 2 MB

const EXT_MAP: Record<string, string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/jpg": "jpg",
  "image/webp": "webp",
};

export async function POST(req: Request) {
  try {
    const raw = await getActiveRawProfile();
    if (!raw) {
      return NextResponse.json({ ok: false, error: "Silakan masuk ke profil terlebih dahulu." }, { status: 401 });
    }

    const form = await req.formData();
    const file = form.get("file");
    if (!(file instanceof File)) {
      return NextResponse.json({ ok: false, error: "File foto profil tidak ditemukan." }, { status: 400 });
    }

    const ext = EXT_MAP[file.type.toLowerCase()];
    if (!ext) {
      return NextResponse.json(
        { ok: false, error: "Format foto harus PNG, JPG, atau WebP." },
        { status: 400 },
      );
    }
    if (file.size > MAX_BYTES) {
      return NextResponse.json({ ok: false, error: "Ukuran foto maksimal 2 MB." }, { status: 400 });
    }

    const buf = Buffer.from(await file.arrayBuffer());
    const realExt = sniffImageExt(buf);
    if (!realExt || realExt === "gif") {
      return NextResponse.json(
        { ok: false, error: "Isi berkas foto profil tidak valid (harus PNG, JPG, atau WebP asli)." },
        { status: 400 },
      );
    }
    mkdirSync(AVATAR_DIR, { recursive: true });
    const filename = `${randomUUID()}.${realExt}`;
    const fullNewPath = path.join(AVATAR_DIR, filename);
    writeFileSync(fullNewPath, buf);

    const avatarPath = `/api/avatar/${filename}`;
    const updated = updateProfileRow(raw.id, { avatarPath });
    if (!updated) {
      try {
        unlinkSync(fullNewPath);
      } catch {
        // ignore cleanup error
      }
      return NextResponse.json({ ok: false, error: "Profil tidak ditemukan." }, { status: 404 });
    }

    // Delete previous avatar file ONLY after DB update succeeds
    if (raw.avatar_path.startsWith("/api/avatar/")) {
      const oldName = path.basename(raw.avatar_path);
      if (/^[a-z0-9-]+\.(png|jpg|webp)$/i.test(oldName)) {
        try {
          unlinkSync(path.join(AVATAR_DIR, oldName));
        } catch {
          // ignore missing file
        }
      }
    }

    // Sync avatar URL across linked comments & approvals
    if (updated) {
      await withStoreLock(async () => {
        const store = await readStore();
        let dirty = false;
        for (const proj of store.projects) {
          if (proj.approvedById === updated.id) {
            proj.approvedByAvatar = avatarPath;
            dirty = true;
          }
          for (const c of proj.comments) {
            if (c.authorId === updated.id) {
              c.authorAvatar = avatarPath;
              dirty = true;
            }
            for (const r of c.replies ?? []) {
              if (r.authorId === updated.id) {
                r.authorAvatar = avatarPath;
                dirty = true;
              }
            }
          }
        }
        if (dirty) await writeStore(store);
      });
    }

    return NextResponse.json({ ok: true, profile: updated });
  } catch {
    return NextResponse.json({ ok: false, error: "Gagal mengunggah foto profil." }, { status: 500 });
  }
}

export async function DELETE() {
  try {
    const raw = await getActiveRawProfile();
    if (!raw) {
      return NextResponse.json({ ok: false, error: "Silakan masuk ke profil terlebih dahulu." }, { status: 401 });
    }
    const updated = updateProfileRow(raw.id, { avatarPath: "" });
    if (!updated) {
      return NextResponse.json({ ok: false, error: "Profil tidak ditemukan." }, { status: 404 });
    }
    if (raw.avatar_path.startsWith("/api/avatar/")) {
      const oldName = path.basename(raw.avatar_path);
      if (/^[a-z0-9-]+\.(png|jpg|webp)$/i.test(oldName)) {
        try {
          unlinkSync(path.join(AVATAR_DIR, oldName));
        } catch {
          // ignore missing file
        }
      }
    }
    if (updated) {
      await withStoreLock(async () => {
        const store = await readStore();
        let dirty = false;
        for (const proj of store.projects) {
          if (proj.approvedById === updated.id) {
            proj.approvedByAvatar = "";
            dirty = true;
          }
          for (const c of proj.comments) {
            if (c.authorId === updated.id) {
              c.authorAvatar = "";
              dirty = true;
            }
            for (const r of c.replies ?? []) {
              if (r.authorId === updated.id) {
                r.authorAvatar = "";
                dirty = true;
              }
            }
          }
        }
        if (dirty) await writeStore(store);
      });
    }
    return NextResponse.json({ ok: true, profile: updated });
  } catch {
    return NextResponse.json({ ok: false, error: "Gagal menghapus foto profil." }, { status: 500 });
  }
}
