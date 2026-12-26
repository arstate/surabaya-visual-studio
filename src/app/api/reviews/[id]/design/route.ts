import { NextResponse } from "next/server";
import { z } from "zod";
import { readStore, withStoreLock, writeStore } from "@/lib/store";
import { getActiveProfile, isPrivilegedRole } from "@/lib/auth";
import { sniffImageExt } from "@/lib/file-magic";
import { isValidProjectId } from "@/lib/format";

export const dynamic = "force-dynamic";

const ALLOWED_IMAGE_PREFIX = /^data:image\/(?:png|jpeg|jpg|webp);base64,/i;
const safeUrlSchema = z
  .string()
  .trim()
  .max(500)
  .refine((val) => {
    if (!val) return true;
    try {
      const u = new URL(val);
      return u.protocol === "https:" || u.protocol === "http:";
    } catch {
      return false;
    }
  }, "Tautan desain harus diawali https:// atau http://.");

const designSchema = z.object({
  designApp: z.string().trim().max(60).optional(),
  designLink: safeUrlSchema.optional(),
  designNotes: z.string().trim().max(1500).optional(),
  // ~2.8 MB base64 cap for local JSON store
  previewImage: z
    .string()
    .max(3_800_000, "Ukuran gambar terlalu besar (maks sekitar 2,5 MB).")
    .refine(
      (val) => {
        if (!val) return true;
        if (val.startsWith("/assets/")) {
          return !val.includes("..") && /^\/assets\/[a-z0-9/._-]+\.(png|jpg|jpeg|webp)$/i.test(val);
        }
        return ALLOWED_IMAGE_PREFIX.test(val);
      },
      "Format gambar harus PNG, JPG, atau WebP.",
    )
    .optional(),
});

export async function PATCH(
  req: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const activeProfile = await getActiveProfile();
    if (!activeProfile) {
      return NextResponse.json(
        { ok: false, error: "Silakan masuk ke profil terlebih dahulu." },
        { status: 401 },
      );
    }
    const { id } = await context.params;
    if (!isValidProjectId(id)) {
      return NextResponse.json({ ok: false, error: "ID proyek tidak valid." }, { status: 400 });
    }
    const body = await req.json();
    const parsed = designSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { ok: false, error: parsed.error.issues[0]?.message || "Data lampiran desain tidak valid." },
        { status: 400 },
      );
    }
    if (parsed.data.previewImage?.startsWith("data:image/")) {
      const commaIdx = parsed.data.previewImage.indexOf(",");
      const headB64 = commaIdx !== -1 ? parsed.data.previewImage.slice(commaIdx + 1, commaIdx + 64) : "";
      const headExt = sniffImageExt(Buffer.from(headB64, "base64"));
      if (!headExt || headExt === "gif") {
        return NextResponse.json(
          { ok: false, error: "Isi gambar pratinjau tidak valid (harus PNG, JPG, atau WebP asli)." },
          { status: 400 },
        );
      }
    }

    const result = await withStoreLock(async () => {
      const store = await readStore();
      const project = store.projects.find((p) => p.id === id);
      if (!project) return "not_found" as const;
      const isOwner = Boolean(project.picId && project.picId === activeProfile.id);
      if (!isOwner && !isPrivilegedRole(activeProfile.role)) {
        return "forbidden" as const;
      }

      if (parsed.data.designApp !== undefined) {
        project.designApp = parsed.data.designApp || undefined;
      }
      if (parsed.data.designLink !== undefined) {
        project.designLink = parsed.data.designLink || undefined;
      }
      if (parsed.data.designNotes !== undefined) {
        project.designNotes = parsed.data.designNotes || undefined;
      }
      if (parsed.data.previewImage !== undefined) {
        project.previewImage = parsed.data.previewImage || undefined;
      }
      project.updatedAt = new Date().toISOString();
      await writeStore(store);
      return project;
    });

    if (result === "not_found") {
      return NextResponse.json({ ok: false, error: "Ruang review tidak ditemukan." }, { status: 404 });
    }
    if (result === "forbidden") {
      return NextResponse.json(
        { ok: false, error: "Hanya pembuat proyek, Admin IKP, atau Reviewer yang dapat mengubah lampiran desain." },
        { status: 403 },
      );
    }
    return NextResponse.json({ ok: true, project: result });
  } catch {
    return NextResponse.json(
      { ok: false, error: "Gagal menyimpan lampiran desain." },
      { status: 500 },
    );
  }
}
