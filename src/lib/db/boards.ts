import "server-only";
import { getDb } from "./connection";
import type { MoodboardItem, StoryboardScene } from "@/types/studio";

interface RawMoodboardRow {
  id: string;
  project_id: string;
  kind: MoodboardItem["kind"];
  title: string;
  url: string;
  hex: string;
  note: string;
  sort_order: number;
  created_by_id: string;
  created_by: string;
  created_by_avatar: string;
  created_at: string;
}

interface ShotMetaPayload {
  shotSize?: string;
  movement?: string;
  gear?: string;
  location?: string;
  extInt?: "EXT" | "INT";
  sound?: boolean;
  preferred?: boolean;
}

interface RawStoryboardRow {
  id: string;
  project_id: string;
  scene_order: number;
  title: string;
  duration_sec: number;
  visual: string;
  on_screen_text: string;
  voiceover: string;
  frame_url: string;
  kind?: string;
  scene_number?: number | null;
  shot_number?: number | null;
  shot_meta_json?: string | null;
  status: StoryboardScene["status"];
  created_by_id: string;
  created_by: string;
  created_by_avatar: string;
  created_at: string;
}

export const MAX_SAFE_DURATION_SEC = 86_400; // 24h anti-overflow guard, uncapped for normal videos

function parseShotMeta(raw?: string | null): ShotMetaPayload {
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    const obj = parsed as Partial<ShotMetaPayload>;
    return {
      shotSize: typeof obj.shotSize === "string" && obj.shotSize.trim() ? obj.shotSize.trim() : undefined,
      movement: typeof obj.movement === "string" && obj.movement.trim() ? obj.movement.trim() : undefined,
      gear: typeof obj.gear === "string" && obj.gear.trim() ? obj.gear.trim() : undefined,
      location: typeof obj.location === "string" && obj.location.trim() ? obj.location.trim() : undefined,
      extInt: obj.extInt === "EXT" || obj.extInt === "INT" ? obj.extInt : undefined,
      sound: typeof obj.sound === "boolean" ? obj.sound : undefined,
      preferred: typeof obj.preferred === "boolean" ? obj.preferred : undefined,
    };
  } catch {
    return {};
  }
}

function serializeShotMeta(meta: ShotMetaPayload): string {
  const out: ShotMetaPayload = {};
  if (meta.shotSize !== undefined && meta.shotSize.trim()) out.shotSize = meta.shotSize.trim();
  if (meta.movement !== undefined && meta.movement.trim()) out.movement = meta.movement.trim();
  if (meta.gear !== undefined && meta.gear.trim()) out.gear = meta.gear.trim();
  if (meta.location !== undefined && meta.location.trim()) out.location = meta.location.trim();
  if (meta.extInt === "EXT" || meta.extInt === "INT") out.extInt = meta.extInt;
  if (typeof meta.sound === "boolean") out.sound = meta.sound;
  if (typeof meta.preferred === "boolean") out.preferred = meta.preferred;
  return JSON.stringify(out);
}

function normalizePositiveInt(val: unknown, fallback: number): number {
  const n = Math.floor(Number(val));
  return Number.isFinite(n) && n >= 1 ? n : fallback;
}

function normalizeDurationSec(val: unknown, fallback = 3): number {
  const n = Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(MAX_SAFE_DURATION_SEC, Math.max(0.5, Math.round(n * 100) / 100));
}

function mapMoodboardRow(r: RawMoodboardRow): MoodboardItem {
  return {
    id: r.id,
    kind: r.kind,
    title: r.title,
    url: r.url || undefined,
    hex: r.hex || undefined,
    note: r.note || undefined,
    createdById: r.created_by_id || undefined,
    createdBy: r.created_by,
    createdByAvatar: r.created_by_avatar || undefined,
    createdAt: r.created_at,
  };
}

function mapStoryboardRow(r: RawStoryboardRow): StoryboardScene {
  const meta = parseShotMeta(r.shot_meta_json);
  return {
    id: r.id,
    order: r.scene_order,
    title: r.title,
    durationSec: normalizeDurationSec(r.duration_sec, 3),
    visual: r.visual,
    onScreenText: r.on_screen_text || undefined,
    voiceover: r.voiceover || undefined,
    frameUrl: r.frame_url || undefined,
    kind: r.kind === "pdf" ? "pdf" : "scene",
    sceneNumber: normalizePositiveInt(r.scene_number, r.scene_order),
    shotNumber: normalizePositiveInt(r.shot_number, 1),
    shotSize: meta.shotSize,
    movement: meta.movement,
    gear: meta.gear,
    location: meta.location,
    extInt: meta.extInt,
    sound: meta.sound,
    preferred: meta.preferred,
    status: r.status,
    createdById: r.created_by_id || undefined,
    createdBy: r.created_by,
    createdByAvatar: r.created_by_avatar || undefined,
    createdAt: r.created_at,
  };
}

export function listMoodboardItems(projectId: string): MoodboardItem[] {
  const db = getDb();
  const rows = db
    .prepare(
      "SELECT * FROM moodboard_items WHERE project_id = ? ORDER BY sort_order ASC, created_at ASC",
    )
    .all(projectId) as unknown as RawMoodboardRow[];
  return rows.map(mapMoodboardRow);
}

export function getMoodboardItemById(projectId: string, itemId: string): MoodboardItem | null {
  const db = getDb();
  const row = db
    .prepare("SELECT * FROM moodboard_items WHERE project_id = ? AND id = ?")
    .get(projectId, itemId) as unknown as RawMoodboardRow | undefined;
  return row ? mapMoodboardRow(row) : null;
}

export function insertMoodboardItem(
  projectId: string,
  item: Omit<MoodboardItem, "id" | "createdAt"> & { id?: string },
): MoodboardItem {
  const db = getDb();
  const id = item.id || `mb_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
  const now = new Date().toISOString();
  db.exec("BEGIN IMMEDIATE");
  try {
    const maxRow = db
      .prepare("SELECT COALESCE(MAX(sort_order), 0) AS max_order FROM moodboard_items WHERE project_id = ?")
      .get(projectId) as { max_order: number };
    db.prepare(`
      INSERT INTO moodboard_items (
        id, project_id, kind, title, url, hex, note, sort_order,
        created_by_id, created_by, created_by_avatar, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      id,
      projectId,
      item.kind,
      item.title,
      item.url || "",
      item.hex || "",
      item.note || "",
      Number(maxRow?.max_order ?? 0) + 1,
      item.createdById || "",
      item.createdBy,
      item.createdByAvatar || "",
      now,
      now,
    );
    db.exec("COMMIT");
  } catch (err) {
    db.exec("ROLLBACK");
    throw err;
  }
  return getMoodboardItemById(projectId, id)!;
}

export function updateMoodboardItem(
  projectId: string,
  itemId: string,
  patch: { title?: string; url?: string; hex?: string; note?: string },
): MoodboardItem | null {
  const db = getDb();
  const prev = db
    .prepare("SELECT * FROM moodboard_items WHERE project_id = ? AND id = ?")
    .get(projectId, itemId) as unknown as RawMoodboardRow | undefined;
  if (!prev) return null;
  const now = new Date().toISOString();
  db.prepare(`
    UPDATE moodboard_items
    SET title = ?, url = ?, hex = ?, note = ?, updated_at = ?
    WHERE project_id = ? AND id = ?
  `).run(
    patch.title !== undefined ? patch.title : prev.title,
    patch.url !== undefined ? patch.url : prev.url,
    patch.hex !== undefined ? patch.hex : prev.hex,
    patch.note !== undefined ? patch.note : prev.note,
    now,
    projectId,
    itemId,
  );
  return getMoodboardItemById(projectId, itemId);
}

export function deleteMoodboardItem(projectId: string, itemId: string): MoodboardItem | null {
  const db = getDb();
  const existing = getMoodboardItemById(projectId, itemId);
  if (!existing) return null;
  db.prepare("DELETE FROM moodboard_items WHERE project_id = ? AND id = ?").run(projectId, itemId);
  return existing;
}

export function listStoryboardScenes(projectId: string): StoryboardScene[] {
  const db = getDb();
  const rows = db
    .prepare(
      "SELECT * FROM storyboard_scenes WHERE project_id = ? ORDER BY scene_order ASC, COALESCE(scene_number, scene_order) ASC, COALESCE(shot_number, 1) ASC, created_at ASC",
    )
    .all(projectId) as unknown as RawStoryboardRow[];
  return rows.map(mapStoryboardRow);
}

export function getStoryboardSceneById(projectId: string, sceneId: string): StoryboardScene | null {
  const db = getDb();
  const row = db
    .prepare("SELECT * FROM storyboard_scenes WHERE project_id = ? AND id = ?")
    .get(projectId, sceneId) as unknown as RawStoryboardRow | undefined;
  return row ? mapStoryboardRow(row) : null;
}

export function insertStoryboardScene(
  projectId: string,
  scene: Omit<StoryboardScene, "id" | "order" | "createdAt"> & { id?: string; order?: number },
): StoryboardScene {
  const db = getDb();
  const id = scene.id || `sb_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
  const now = new Date().toISOString();
  db.exec("BEGIN IMMEDIATE");
  try {
    const maxRow = db
      .prepare("SELECT COALESCE(MAX(scene_order), 0) AS max_order FROM storyboard_scenes WHERE project_id = ?")
      .get(projectId) as { max_order: number };
    const order =
      scene.order !== undefined
        ? normalizePositiveInt(scene.order, Number(maxRow?.max_order ?? 0) + 1)
        : Number(maxRow?.max_order ?? 0) + 1;
    const sceneNumber = scene.sceneNumber !== undefined ? normalizePositiveInt(scene.sceneNumber, order) : order;
    const shotNumber = scene.shotNumber !== undefined ? normalizePositiveInt(scene.shotNumber, 1) : 1;
    const shotMetaJson = serializeShotMeta({
      shotSize: scene.shotSize,
      movement: scene.movement,
      gear: scene.gear,
      location: scene.location,
      extInt: scene.extInt,
      sound: scene.sound,
      preferred: scene.preferred,
    });
    db.prepare(`
      INSERT INTO storyboard_scenes (
        id, project_id, scene_order, title, duration_sec, visual,
        on_screen_text, voiceover, frame_url, kind, scene_number, shot_number, shot_meta_json, status,
        created_by_id, created_by, created_by_avatar, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      id,
      projectId,
      order,
      scene.title,
      normalizeDurationSec(scene.durationSec, 3),
      scene.visual,
      scene.onScreenText || "",
      scene.voiceover || "",
      scene.frameUrl || "",
      scene.kind === "pdf" ? "pdf" : "scene",
      sceneNumber,
      shotNumber,
      shotMetaJson,
      scene.status || "draft",
      scene.createdById || "",
      scene.createdBy,
      scene.createdByAvatar || "",
      now,
      now,
    );
    db.exec("COMMIT");
  } catch (err) {
    db.exec("ROLLBACK");
    throw err;
  }
  return getStoryboardSceneById(projectId, id)!;
}

export function updateStoryboardScene(
  projectId: string,
  sceneId: string,
  patch: {
    title?: string;
    durationSec?: number;
    visual?: string;
    onScreenText?: string;
    voiceover?: string;
    frameUrl?: string;
    sceneNumber?: number;
    shotNumber?: number;
    shotSize?: string;
    movement?: string;
    gear?: string;
    location?: string;
    extInt?: "EXT" | "INT" | "";
    sound?: boolean;
    preferred?: boolean;
    status?: StoryboardScene["status"];
  },
): StoryboardScene | null {
  const db = getDb();
  const prev = db
    .prepare("SELECT * FROM storyboard_scenes WHERE project_id = ? AND id = ?")
    .get(projectId, sceneId) as unknown as RawStoryboardRow | undefined;
  if (!prev) return null;
  const now = new Date().toISOString();
  const prevMeta = parseShotMeta(prev.shot_meta_json);
  const nextMeta: ShotMetaPayload = {
    shotSize: patch.shotSize !== undefined ? (patch.shotSize.trim() || undefined) : prevMeta.shotSize,
    movement: patch.movement !== undefined ? (patch.movement.trim() || undefined) : prevMeta.movement,
    gear: patch.gear !== undefined ? (patch.gear.trim() || undefined) : prevMeta.gear,
    location: patch.location !== undefined ? (patch.location.trim() || undefined) : prevMeta.location,
    extInt:
      patch.extInt !== undefined
        ? patch.extInt === "EXT" || patch.extInt === "INT"
          ? patch.extInt
          : undefined
        : prevMeta.extInt,
    sound: patch.sound !== undefined ? patch.sound : prevMeta.sound,
    preferred: patch.preferred !== undefined ? patch.preferred : prevMeta.preferred,
  };
  const nextSceneNumber =
    patch.sceneNumber !== undefined
      ? normalizePositiveInt(patch.sceneNumber, normalizePositiveInt(prev.scene_number, prev.scene_order))
      : prev.scene_number ?? prev.scene_order;
  const nextShotNumber =
    patch.shotNumber !== undefined
      ? normalizePositiveInt(patch.shotNumber, normalizePositiveInt(prev.shot_number, 1))
      : prev.shot_number ?? 1;
  db.prepare(`
    UPDATE storyboard_scenes
    SET title = ?, duration_sec = ?, visual = ?, on_screen_text = ?, voiceover = ?, frame_url = ?,
        scene_number = ?, shot_number = ?, shot_meta_json = ?, status = ?, updated_at = ?
    WHERE project_id = ? AND id = ?
  `).run(
    patch.title !== undefined ? patch.title : prev.title,
    patch.durationSec !== undefined ? normalizeDurationSec(patch.durationSec, prev.duration_sec) : prev.duration_sec,
    patch.visual !== undefined ? patch.visual : prev.visual,
    patch.onScreenText !== undefined ? patch.onScreenText : prev.on_screen_text,
    patch.voiceover !== undefined ? patch.voiceover : prev.voiceover,
    patch.frameUrl !== undefined ? patch.frameUrl : prev.frame_url,
    nextSceneNumber,
    nextShotNumber,
    serializeShotMeta(nextMeta),
    patch.status !== undefined ? patch.status : prev.status,
    now,
    projectId,
    sceneId,
  );
  return getStoryboardSceneById(projectId, sceneId);
}

export function replaceStoryboardNonPdfScenes(
  projectId: string,
  scenes: Array<Omit<StoryboardScene, "id" | "order" | "createdAt"> & { id?: string; order?: number }>,
): { removed: StoryboardScene[]; inserted: StoryboardScene[] } {
  const db = getDb();
  const now = new Date().toISOString();
  let removed: StoryboardScene[] = [];
  db.exec("BEGIN IMMEDIATE");
  try {
    const oldRows = db
      .prepare(
        "SELECT * FROM storyboard_scenes WHERE project_id = ? AND COALESCE(kind, 'scene') != 'pdf'",
      )
      .all(projectId) as unknown as RawStoryboardRow[];
    removed = oldRows.map(mapStoryboardRow);
    db.prepare(
      "DELETE FROM storyboard_scenes WHERE project_id = ? AND COALESCE(kind, 'scene') != 'pdf'",
    ).run(projectId);
    const maxRow = db
      .prepare("SELECT COALESCE(MAX(scene_order), 0) AS max_order FROM storyboard_scenes WHERE project_id = ?")
      .get(projectId) as { max_order: number };
    const baseOrder = Number(maxRow?.max_order ?? 0) + 1;
    const ins = db.prepare(`
      INSERT INTO storyboard_scenes (
        id, project_id, scene_order, title, duration_sec, visual,
        on_screen_text, voiceover, frame_url, kind, scene_number, shot_number, shot_meta_json, status,
        created_by_id, created_by, created_by_avatar, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    scenes.forEach((scene, idx) => {
      const id = scene.id || `sb_${Date.now().toString(36)}_${idx}_${Math.random().toString(36).slice(2, 6)}`;
      const order =
        scene.order !== undefined ? normalizePositiveInt(scene.order, baseOrder + idx) : baseOrder + idx;
      const sceneNumber =
        scene.sceneNumber !== undefined ? normalizePositiveInt(scene.sceneNumber, order) : order;
      const shotNumber = scene.shotNumber !== undefined ? normalizePositiveInt(scene.shotNumber, 1) : 1;
      const shotMetaJson = serializeShotMeta({
        shotSize: scene.shotSize,
        movement: scene.movement,
        gear: scene.gear,
        location: scene.location,
        extInt: scene.extInt,
        sound: scene.sound,
        preferred: scene.preferred,
      });
      ins.run(
        id,
        projectId,
        order,
        scene.title,
        normalizeDurationSec(scene.durationSec, 3),
        scene.visual,
        scene.onScreenText || "",
        scene.voiceover || "",
        scene.frameUrl || "",
        scene.kind === "pdf" ? "pdf" : "scene",
        sceneNumber,
        shotNumber,
        shotMetaJson,
        scene.status || "draft",
        scene.createdById || "",
        scene.createdBy,
        scene.createdByAvatar || "",
        now,
        now,
      );
    });
    db.exec("COMMIT");
  } catch (err) {
    db.exec("ROLLBACK");
    throw err;
  }
  return { removed, inserted: listStoryboardScenes(projectId) };
}

export function appendStoryboardNonPdfScenes(
  projectId: string,
  scenes: Array<Omit<StoryboardScene, "id" | "order" | "createdAt"> & { id?: string }>,
): StoryboardScene[] {
  const db = getDb();
  const now = new Date().toISOString();
  db.exec("BEGIN IMMEDIATE");
  try {
    const maxRow = db
      .prepare("SELECT COALESCE(MAX(scene_order), 0) AS max_order FROM storyboard_scenes WHERE project_id = ?")
      .get(projectId) as { max_order: number };
    const baseOrder = Number(maxRow?.max_order ?? 0) + 1;
    const ins = db.prepare(`
      INSERT INTO storyboard_scenes (
        id, project_id, scene_order, title, duration_sec, visual,
        on_screen_text, voiceover, frame_url, kind, scene_number, shot_number, shot_meta_json, status,
        created_by_id, created_by, created_by_avatar, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    scenes.forEach((scene, idx) => {
      const id = scene.id || `sb_${Date.now().toString(36)}_${idx}_${Math.random().toString(36).slice(2, 6)}`;
      const order = baseOrder + idx;
      const sceneNumber =
        scene.sceneNumber !== undefined ? normalizePositiveInt(scene.sceneNumber, order) : order;
      const shotNumber = scene.shotNumber !== undefined ? normalizePositiveInt(scene.shotNumber, 1) : 1;
      const shotMetaJson = serializeShotMeta({
        shotSize: scene.shotSize,
        movement: scene.movement,
        gear: scene.gear,
        location: scene.location,
        extInt: scene.extInt,
        sound: scene.sound,
        preferred: scene.preferred,
      });
      ins.run(
        id,
        projectId,
        order,
        scene.title,
        normalizeDurationSec(scene.durationSec, 3),
        scene.visual,
        scene.onScreenText || "",
        scene.voiceover || "",
        scene.frameUrl || "",
        scene.kind === "pdf" ? "pdf" : "scene",
        sceneNumber,
        shotNumber,
        shotMetaJson,
        scene.status || "draft",
        scene.createdById || "",
        scene.createdBy,
        scene.createdByAvatar || "",
        now,
        now,
      );
    });
    db.exec("COMMIT");
  } catch (err) {
    db.exec("ROLLBACK");
    throw err;
  }
  return listStoryboardScenes(projectId);
}

export function clearStoryboardNonPdfScenes(projectId: string): StoryboardScene[] {
  const db = getDb();
  const rows = db
    .prepare(
      "SELECT * FROM storyboard_scenes WHERE project_id = ? AND COALESCE(kind, 'scene') != 'pdf'",
    )
    .all(projectId) as unknown as RawStoryboardRow[];
  db.prepare(
    "DELETE FROM storyboard_scenes WHERE project_id = ? AND COALESCE(kind, 'scene') != 'pdf'",
  ).run(projectId);
  return rows.map(mapStoryboardRow);
}

export function moveStoryboardScene(
  projectId: string,
  sceneId: string,
  direction: "up" | "down",
  nonPdfOnly = false,
): StoryboardScene[] {
  const db = getDb();
  db.exec("BEGIN IMMEDIATE");
  try {
    const rows = db
      .prepare(
        "SELECT id, COALESCE(kind, 'scene') AS kind FROM storyboard_scenes WHERE project_id = ? ORDER BY scene_order ASC, COALESCE(scene_number, scene_order) ASC, COALESCE(shot_number, 1) ASC, created_at ASC",
      )
      .all(projectId) as Array<{ id: string; kind: string }>;
    const idx = rows.findIndex((r) => r.id === sceneId);
    if (idx === -1) {
      db.exec("COMMIT");
      return listStoryboardScenes(projectId);
    }
    const step = direction === "up" ? -1 : 1;
    let swapIdx = -1;
    if (nonPdfOnly) {
      for (let i = idx + step; i >= 0 && i < rows.length; i += step) {
        if (rows[i].kind !== "pdf") {
          swapIdx = i;
          break;
        }
      }
    } else {
      const candidate = idx + step;
      if (candidate >= 0 && candidate < rows.length) swapIdx = candidate;
    }
    if (swapIdx === -1) {
      db.exec("COMMIT");
      return listStoryboardScenes(projectId);
    }
    const nextIds = rows.map((r) => r.id);
    [nextIds[idx], nextIds[swapIdx]] = [nextIds[swapIdx], nextIds[idx]];
    const upd = db.prepare("UPDATE storyboard_scenes SET scene_order = ? WHERE project_id = ? AND id = ?");
    nextIds.forEach((id, i) => upd.run(i + 1, projectId, id));
    db.exec("COMMIT");
  } catch (err) {
    db.exec("ROLLBACK");
    throw err;
  }
  return listStoryboardScenes(projectId);
}

export function deleteStoryboardScene(projectId: string, sceneId: string): StoryboardScene | null {
  const db = getDb();
  const existing = getStoryboardSceneById(projectId, sceneId);
  if (!existing) return null;
  db.prepare("DELETE FROM storyboard_scenes WHERE project_id = ? AND id = ?").run(projectId, sceneId);
  return existing;
}

export function listAllProjectBoards(): {
  moodboardByProject: Map<string, MoodboardItem[]>;
  storyboardByProject: Map<string, StoryboardScene[]>;
} {
  const db = getDb();
  const mbRows = db
    .prepare("SELECT * FROM moodboard_items ORDER BY sort_order ASC, created_at ASC")
    .all() as unknown as RawMoodboardRow[];
  const sbRows = db
    .prepare("SELECT * FROM storyboard_scenes ORDER BY scene_order ASC, COALESCE(scene_number, scene_order) ASC, COALESCE(shot_number, 1) ASC, created_at ASC")
    .all() as unknown as RawStoryboardRow[];

  const moodboardByProject = new Map<string, MoodboardItem[]>();
  for (const r of mbRows) {
    const item = mapMoodboardRow(r);
    const list = moodboardByProject.get(r.project_id) ?? [];
    list.push(item);
    moodboardByProject.set(r.project_id, list);
  }

  const storyboardByProject = new Map<string, StoryboardScene[]>();
  for (const r of sbRows) {
    const scene = mapStoryboardRow(r);
    const list = storyboardByProject.get(r.project_id) ?? [];
    list.push(scene);
    storyboardByProject.set(r.project_id, list);
  }

  return { moodboardByProject, storyboardByProject };
}

export function deleteProjectBoard(projectId: string): void {
  const db = getDb();
  db.exec("BEGIN");
  try {
    db.prepare("DELETE FROM moodboard_items WHERE project_id = ?").run(projectId);
    db.prepare("DELETE FROM storyboard_scenes WHERE project_id = ?").run(projectId);
    db.exec("COMMIT");
  } catch (err) {
    db.exec("ROLLBACK");
    throw err;
  }
}
