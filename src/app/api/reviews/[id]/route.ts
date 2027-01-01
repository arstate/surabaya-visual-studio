import { rmSync } from "node:fs";
import path from "node:path";
import { NextResponse } from "next/server";
import { getActiveProfile, isPrivilegedRole } from "@/lib/auth";
import { isValidProjectId } from "@/lib/format";
import { getProjectById, readStore, withStoreLock, writeStore } from "@/lib/store";
import { deleteProjectBoard, listMoodboardItems, listStoryboardScenes } from "@/lib/sqlite";

export const dynamic = "force-dynamic";

const MEDIA_ROOT = path.join(process.cwd(), "data", "media");

export async function GET(
  _req: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const activeProfile = await getActiveProfile();
    if (!activeProfile) {
      return NextResponse.json(
        { ok: false, error: "Silakan masuk ke profil terlebih dahulu untuk melihat detail proyek." },
        { status: 401 },
      );
    }
    const { id } = await context.params;
    if (!isValidProjectId(id)) {
      return NextResponse.json({ ok: false, error: "ID tidak valid." }, { status: 400 });
    }
    const project = await getProjectById(id);
    if (!project) {
      return NextResponse.json({ ok: false, error: "Ruang review tidak ditemukan." }, { status: 404 });
    }
    return NextResponse.json({
      ok: true,
      project: {
        ...project,
        moodboard: listMoodboardItems(id),
        storyboard: listStoryboardScenes(id),
      },
    });
  } catch {
    return NextResponse.json({ ok: false, error: "Gagal membaca ruang review." }, { status: 500 });
  }
}

export async function DELETE(
  _req: Request,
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
      return NextResponse.json({ ok: false, error: "ID tidak valid." }, { status: 400 });
    }
    const result = await withStoreLock(async () => {
      const store = await readStore();
      const target = store.projects.find((p) => p.id === id);
      if (!target) return "not_found" as const;
      const isOwner = Boolean(target.picId && target.picId === activeProfile.id);
      if (!isOwner && !isPrivilegedRole(activeProfile.roles ?? activeProfile.role)) {
        return "forbidden" as const;
      }
      store.projects = store.projects.filter((p) => p.id !== id);
      await writeStore(store);
      return "deleted" as const;
    });
    if (result === "not_found") {
      return NextResponse.json({ ok: false, error: "Ruang review tidak ditemukan." }, { status: 404 });
    }
    if (result === "forbidden") {
      return NextResponse.json(
        { ok: false, error: "Hanya PIC proyek atau Reviewer / Admin IKP yang dapat menghapus proyek." },
        { status: 403 },
      );
    }
    // Remove orphaned SQLite moodboard/storyboard rows and uploaded media folder on disk
    try {
      deleteProjectBoard(id);
    } catch {
      // Ignore cleanup error
    }
    try {
      rmSync(path.join(MEDIA_ROOT, path.basename(id)), { recursive: true, force: true });
    } catch {
      // Ignore missing folder
    }
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ ok: false, error: "Gagal menghapus ruang review." }, { status: 500 });
  }
}
