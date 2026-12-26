import { NextResponse } from "next/server";
import { z } from "zod";
import { readStore, withStoreLock, writeStore } from "@/lib/store";
import { getActiveProfile, isPrivilegedRole } from "@/lib/auth";
import { isValidProjectId } from "@/lib/format";

export const dynamic = "force-dynamic";

const versionSchema = z.object({
  note: z.string().trim().min(2).max(200),
  label: z.string().trim().min(2).max(60).optional(),
  headlineUpdate: z.string().trim().max(120).optional(),
  slideNumber: z.number().int().min(1).max(500).optional(),
});

export async function POST(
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
    const parsed = versionSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ ok: false, error: "Catatan versi tidak valid." }, { status: 400 });
    }

    const out = await withStoreLock(async () => {
      const store = await readStore();
      const project = store.projects.find((p) => p.id === id);
      if (!project) return "not_found" as const;
      const isOwner = Boolean(project.picId && project.picId === activeProfile.id);
      if (!isOwner && !isPrivilegedRole(activeProfile.roles ?? activeProfile.role)) {
        return "forbidden" as const;
      }
      const prev = project.versions[project.versions.length - 1];
      if (!prev) return "no_base" as const;

      const nextNum = project.currentVersion + 1;
      const nextSlides = structuredClone(prev.slides);
      if (parsed.data.headlineUpdate && parsed.data.slideNumber) {
        const target = nextSlides.find((s) => s.index === parsed.data.slideNumber);
        if (target) {
          target.headline = parsed.data.headlineUpdate;
          target.wordCount = `${target.headline} ${target.subheadline}`.trim().split(/\s+/).filter(Boolean).length;
        }
      }

      const now = new Date().toISOString();
      project.versions.push({
        version: nextNum,
        label: parsed.data.label || `Revisi ${nextNum}`,
        createdAt: now,
        note: parsed.data.note,
        slides: nextSlides,
        media: prev.media ? structuredClone(prev.media) : undefined,
      });
      project.currentVersion = nextNum;
      project.status = "menunggu";
      delete project.approvedBy;
      delete project.approvedById;
      delete project.approvedByAvatar;
      delete project.approvedAt;
      project.updatedAt = now;
      await writeStore(store);
      return project;
    });
    if (out === "not_found") {
      return NextResponse.json({ ok: false, error: "Ruang review tidak ditemukan." }, { status: 404 });
    }
    if (out === "forbidden") {
      return NextResponse.json(
        { ok: false, error: "Hanya pembuat proyek, Admin IKP, atau Reviewer yang dapat menambah versi baru." },
        { status: 403 },
      );
    }
    if (out === "no_base") {
      return NextResponse.json({ ok: false, error: "Versi dasar tidak ditemukan." }, { status: 409 });
    }
    return NextResponse.json({ ok: true, project: out }, { status: 201 });
  } catch {
    return NextResponse.json({ ok: false, error: "Gagal menyimpan versi baru." }, { status: 500 });
  }
}
