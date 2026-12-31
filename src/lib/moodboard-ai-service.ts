import "server-only";
import { mkdirSync, unlinkSync, writeFileSync } from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { sniffImageExt } from "@/lib/file-magic";
import { isValidProjectId } from "@/lib/format";
import { searchAndCurateMoodboard, type MoodboardCurationResult } from "@/lib/moodboard-search";
import { deleteMoodboardItem, insertMoodboardItem, listMoodboardItems, listStoryboardScenes } from "@/lib/sqlite";
import type { MoodboardItem, PublicUserProfile, ReviewProject } from "@/types/studio";

const MEDIA_ROOT = path.join(process.cwd(), "data", "media");

function persistDataUrlToMedia(projectId: string, dataUrl: string): { url: string; diskPath: string } | null {
  if (!isValidProjectId(projectId)) return null;
  const m = dataUrl.match(/^data:(image\/(?:png|jpeg|jpg|webp|gif));base64,([A-Za-z0-9+/=]+)$/i);
  if (!m) return null;
  const buf = Buffer.from(m[2], "base64");
  if (buf.length < 128) return null;
  const ext = sniffImageExt(buf);
  if (!ext || !["png", "jpg", "webp", "gif"].includes(ext)) return null;
  const safeProjId = path.basename(projectId);
  const projectDir = path.join(MEDIA_ROOT, safeProjId);
  mkdirSync(projectDir, { recursive: true });
  const filename = `mb-img-${randomUUID().slice(0, 12)}.${ext}`;
  const diskPath = path.join(projectDir, filename);
  writeFileSync(diskPath, buf);
  return { url: `/api/media/${encodeURIComponent(safeProjId)}/${filename}`, diskPath };
}

export async function curateAndSaveMoodboardWeb(params: {
  project: ReviewProject;
  profile: PublicUserProfile;
  prompt?: string;
  targetCount?: number;
  signal?: AbortSignal;
}): Promise<{
  curated: MoodboardCurationResult;
  createdItems: MoodboardItem[];
  moodboard: MoodboardItem[];
}> {
  const { project, profile, prompt, signal } = params;
  // Auto-scale photo count to unique scenes when user didn't pass an explicit targetCount
  const scenes = listStoryboardScenes(project.id).filter((s) => s.kind !== "pdf");
  const uniqueSceneCount = new Set(scenes.map((s) => s.sceneNumber ?? s.order)).size;
  const resolvedTarget =
    params.targetCount !== undefined && Number.isFinite(Number(params.targetCount)) && Number(params.targetCount) >= 1
      ? Math.min(30, Math.max(1, Math.floor(Number(params.targetCount))))
      : Math.min(18, Math.max(5, uniqueSceneCount));

  const curated = await searchAndCurateMoodboard(project, prompt, resolvedTarget, signal);
  const createdItems: MoodboardItem[] = [];
  const writtenFiles: string[] = [];

  try {
    for (const sw of curated.plan.palette) {
      createdItems.push(
        insertMoodboardItem(project.id, {
          kind: "palette",
          title: sw.name.slice(0, 120),
          hex: sw.hex,
          note: sw.note.slice(0, 800),
          createdById: profile.id,
          createdBy: profile.name,
          createdByAvatar: profile.avatarPath || undefined,
        }),
      );
    }

    createdItems.push(
      insertMoodboardItem(project.id, {
        kind: "note",
        title: `Tipografi & Nada — ${curated.plan.typographySubtitle}`.slice(0, 120),
        note: [
          curated.plan.typographyNote,
          curated.plan.tags.length > 0 ? `Tag: ${curated.plan.tags.join(" · ")}` : "",
          `Kurasi AI (${curated.images.length} foto dari ${curated.downloadedCount} terunduh / ${curated.searchedCount} halaman).`,
        ]
          .filter(Boolean)
          .join("\n")
          .slice(0, 800),
        createdById: profile.id,
        createdBy: profile.name,
        createdByAvatar: profile.avatarPath || undefined,
      }),
    );

    for (const img of curated.images) {
      // Never fall back to raw external URL (prevents broken/SSRF remote refs in moodboard PDF)
      const persisted = persistDataUrlToMedia(project.id, img.dataUrl);
      if (!persisted) continue;
      writtenFiles.push(persisted.diskPath);
      const itemTitle = `${img.label} — ${img.title}`.slice(0, 120);
      createdItems.push(
        insertMoodboardItem(project.id, {
          kind: "image",
          title: itemTitle,
          url: persisted.url,
          note: img.pinUrl ? `Sumber: ${img.pinUrl}`.slice(0, 800) : undefined,
          createdById: profile.id,
          createdBy: profile.name,
          createdByAvatar: profile.avatarPath || undefined,
        }),
      );
    }
  } catch (err) {
    // Roll back written files and inserted items on failure
    for (const fp of writtenFiles) {
      try {
        unlinkSync(fp);
      } catch {
        // ignore
      }
    }
    for (const item of createdItems) {
      try {
        deleteMoodboardItem(project.id, item.id);
      } catch {
        // ignore
      }
    }
    throw err;
  }

  return {
    curated,
    createdItems,
    moodboard: listMoodboardItems(project.id),
  };
}
