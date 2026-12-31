import { createWriteStream, mkdirSync, renameSync, unlinkSync } from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { getActiveProfile, isPrivilegedRole } from "@/lib/auth";
import { isPdfBuffer, sniffImageExt } from "@/lib/file-magic";
import { isValidProjectId } from "@/lib/format";
import {
  deleteMoodboardItem,
  deleteStoryboardScene,
  getMoodboardItemById,
  getStoryboardSceneById,
  insertMoodboardItem,
  insertStoryboardScene,
  listMoodboardItems,
  listStoryboardScenes,
  MAX_SAFE_DURATION_SEC,
  moveStoryboardScene,
  updateMoodboardItem,
  updateStoryboardScene,
} from "@/lib/sqlite";
import { getProjectById } from "@/lib/store";

export const dynamic = "force-dynamic";

const MEDIA_ROOT = path.join(process.cwd(), "data", "media");
const MAX_BOARD_IMAGE_BYTES = 10 * 1024 * 1024; // 10 MB
const MAX_BOARD_PDF_BYTES = 25 * 1024 * 1024; // 25 MB

const itemIdSchema = z.string().trim().min(1).max(80).regex(/^[a-z0-9_-]+$/i);
const LOCAL_MEDIA_URL_RE = /^\/api\/media\/[a-z0-9_-]+\/[a-z0-9-]+\.(png|jpg|webp|gif|pdf)$/i;

function safeHttpUrl(val?: string | null, expectedProjectId?: string): string | undefined {
  if (!val) return undefined;
  const trimmed = val.trim();
  if (!trimmed) return undefined;
  if (trimmed.startsWith("/api/media/")) {
    if (!LOCAL_MEDIA_URL_RE.test(trimmed)) return undefined;
    if (expectedProjectId && !trimmed.startsWith(`/api/media/${encodeURIComponent(expectedProjectId)}/`)) {
      return undefined;
    }
    return trimmed;
  }
  try {
    const u = new URL(trimmed);
    if (u.protocol === "https:" || u.protocol === "http:") return u.toString();
    return undefined;
  } catch {
    return undefined;
  }
}

function safeHex(val?: string | null): string | undefined {
  if (!val) return undefined;
  const t = val.trim().toUpperCase();
  if (!/^#[0-9A-F]{6}$/.test(t)) return undefined;
  return t;
}

function safeUnlinkLocalMedia(projectId: string, url?: string | null) {
  const prefix = `/api/media/${encodeURIComponent(projectId)}/`;
  if (!url || !url.startsWith(prefix)) return;
  const filename = path.basename(url);
  if (!/^[a-z0-9-]+\.(png|jpg|webp|gif|pdf)$/i.test(filename)) return;
  try {
    unlinkSync(path.join(MEDIA_ROOT, path.basename(projectId), filename));
  } catch {
    // Ignore missing file
  }
}

async function saveBoardFile(
  projectId: string,
  file: File,
  allowPdf: boolean,
): Promise<{ ok: true; url: string; kind: "image" | "pdf" } | { ok: false; error: string }> {
  const isPdfCandidate =
    allowPdf &&
    ((file.type || "").toLowerCase() === "application/pdf" ||
      /\.pdf$/i.test(file.name || ""));
  const maxBytes = isPdfCandidate ? MAX_BOARD_PDF_BYTES : MAX_BOARD_IMAGE_BYTES;
  if (file.size === 0 || file.size > maxBytes) {
    return {
      ok: false,
      error: isPdfCandidate
        ? "Ukuran PDF harus di antara 1 B sampai 25 MB."
        : "Ukuran gambar harus di antara 1 B sampai 10 MB.",
    };
  }
  const projectDir = path.join(MEDIA_ROOT, path.basename(projectId));
  mkdirSync(projectDir, { recursive: true });
  const tmpPath = path.join(projectDir, `tmp-${randomUUID()}.part`);
  const ws = createWriteStream(tmpPath);
  const reader = file.stream().getReader();
  const headChunks: Buffer[] = [];
  let headBytes = 0;
  let total = 0;
  let realExt: string | null = null;
  let realKind: "image" | "pdf" = "image";
  let sniffed = false;

  const detect = (buf: Buffer): { ext: string; kind: "image" | "pdf" } | null => {
    if (isPdfCandidate) {
      if (isPdfBuffer(buf)) return { ext: "pdf", kind: "pdf" };
      return null;
    }
    const imgExt = sniffImageExt(buf);
    if (imgExt) return { ext: imgExt, kind: "image" };
    if (allowPdf && isPdfBuffer(buf)) return { ext: "pdf", kind: "pdf" };
    return null;
  };

  const cleanup = () => {
    try {
      ws.destroy();
    } catch {
      // ignore
    }
    try {
      unlinkSync(tmpPath);
    } catch {
      // ignore
    }
  };

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      const chunk = Buffer.from(value);
      total += chunk.length;
      if (total > maxBytes) {
        await reader.cancel();
        cleanup();
        return {
          ok: false,
          error: isPdfCandidate
            ? "Ukuran PDF melebihi batas 25 MB."
            : "Ukuran gambar melebihi batas 10 MB.",
        };
      }
      if (!sniffed) {
        headChunks.push(chunk);
        headBytes += chunk.length;
        if (headBytes >= 32) {
          const hit = detect(Buffer.concat(headChunks));
          sniffed = true;
          if (!hit) {
            await reader.cancel();
            cleanup();
            return {
              ok: false,
              error: allowPdf
                ? "File tidak valid (harus PNG, JPG, WebP, GIF, atau PDF asli)."
                : "Isi gambar tidak valid (harus PNG, JPG, WebP, atau GIF asli).",
            };
          }
          realExt = hit.ext;
          realKind = hit.kind;
        }
      }
      if (!ws.write(chunk)) {
        await new Promise<void>((res) => ws.once("drain", res));
      }
    }
    await new Promise<void>((res, rej) => ws.end((err?: Error | null) => (err ? rej(err) : res())));
    if (!sniffed) {
      const hit = detect(Buffer.concat(headChunks));
      if (!hit) {
        cleanup();
        return {
          ok: false,
          error: allowPdf
            ? "File tidak valid (harus PNG, JPG, WebP, GIF, atau PDF asli)."
            : "Isi gambar tidak valid (harus PNG, JPG, WebP, atau GIF asli).",
        };
      }
      realExt = hit.ext;
      realKind = hit.kind;
    }
    if (isPdfCandidate && total === 0) {
      cleanup();
      return { ok: false, error: "File PDF kosong." };
    }
    const storedName = `brd-${randomUUID().slice(0, 12)}.${realExt}`;
    renameSync(tmpPath, path.join(projectDir, storedName));
    return {
      ok: true,
      url: `/api/media/${encodeURIComponent(projectId)}/${storedName}`,
      kind: realKind,
    };
  } catch {
    cleanup();
    return { ok: false, error: "Gagal menyimpan file ke server." };
  }
}

const createMoodboardSchema = z.object({
  board: z.literal("moodboard"),
  kind: z.enum(["image", "link", "palette", "note", "pdf"]),
  title: z.string().trim().min(1, "Judul item wajib diisi.").max(120),
  url: z.string().trim().max(1000).optional(),
  hex: z.string().trim().max(12).optional(),
  note: z.string().trim().max(800).optional(),
});

const createStoryboardSchema = z.object({
  board: z.literal("storyboard"),
  title: z.string().trim().min(1, "Judul scene wajib diisi.").max(120),
  durationSec: z.number().finite().min(0.5).max(MAX_SAFE_DURATION_SEC).default(3),
  visual: z.string().trim().min(1, "Deskripsi visual wajib diisi.").max(1000),
  onScreenText: z.string().trim().max(400).optional(),
  voiceover: z.string().trim().max(1000).optional(),
  frameUrl: z.string().trim().max(1000).optional(),
  kind: z.enum(["scene", "pdf"]).default("scene"),
  sceneNumber: z.number().int().min(1).optional(),
  shotNumber: z.number().int().min(1).optional(),
  shotSize: z.string().trim().max(60).optional(),
  movement: z.string().trim().max(80).optional(),
  gear: z.string().trim().max(100).optional(),
  location: z.string().trim().max(160).optional(),
  extInt: z.enum(["EXT", "INT"]).optional(),
  sound: z.boolean().optional(),
  preferred: z.boolean().optional(),
  status: z.enum(["draft", "siap", "revisi"]).default("draft"),
});

const patchSchema = z.discriminatedUnion("board", [
  z.object({
    board: z.literal("moodboard"),
    id: itemIdSchema,
    title: z.string().trim().min(1).max(120).optional(),
    url: z.string().trim().max(1000).optional(),
    hex: z.string().trim().max(12).optional(),
    note: z.string().trim().max(800).optional(),
  }),
  z.object({
    board: z.literal("storyboard"),
    id: itemIdSchema,
    move: z.enum(["up", "down"]).optional(),
    nonPdfOnly: z.boolean().optional(),
    title: z.string().trim().min(1).max(120).optional(),
    durationSec: z.number().finite().min(0.5).max(MAX_SAFE_DURATION_SEC).optional(),
    visual: z.string().trim().min(1).max(1000).optional(),
    onScreenText: z.string().trim().max(400).optional(),
    voiceover: z.string().trim().max(1000).optional(),
    frameUrl: z.string().trim().max(1000).optional(),
    sceneNumber: z.number().int().min(1).optional(),
    shotNumber: z.number().int().min(1).optional(),
    shotSize: z.string().trim().max(60).optional(),
    movement: z.string().trim().max(80).optional(),
    gear: z.string().trim().max(100).optional(),
    location: z.string().trim().max(160).optional(),
    extInt: z.enum(["EXT", "INT", ""]).optional(),
    sound: z.boolean().optional(),
    preferred: z.boolean().optional(),
    status: z.enum(["draft", "siap", "revisi"]).optional(),
  }),
]);

export async function GET(
  _req: Request,
  context: { params: Promise<{ id: string }> },
) {
  const activeProfile = await getActiveProfile();
  if (!activeProfile) {
    return NextResponse.json(
      { ok: false, error: "Silakan masuk ke akun terlebih dahulu." },
      { status: 401 },
    );
  }
  const { id } = await context.params;
  if (!isValidProjectId(id)) {
    return NextResponse.json({ ok: false, error: "ID proyek tidak valid." }, { status: 400 });
  }
  const project = await getProjectById(id);
  if (!project) {
    return NextResponse.json({ ok: false, error: "Ruang review tidak ditemukan." }, { status: 404 });
  }
  return NextResponse.json({
    ok: true,
    moodboard: listMoodboardItems(id),
    storyboard: listStoryboardScenes(id),
  });
}

export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const activeProfile = await getActiveProfile();
    if (!activeProfile) {
      return NextResponse.json(
        { ok: false, error: "Silakan masuk ke akun terlebih dahulu." },
        { status: 401 },
      );
    }
    const { id } = await context.params;
    if (!isValidProjectId(id)) {
      return NextResponse.json({ ok: false, error: "ID proyek tidak valid." }, { status: 400 });
    }
    const project = await getProjectById(id);
    if (!project) {
      return NextResponse.json({ ok: false, error: "Ruang review tidak ditemukan." }, { status: 404 });
    }
    // ponytail: unlocked temporarily for team bulk-input even after ACC; restore role/ACC lock before final production.

    const contentType = (req.headers.get("content-type") || "").toLowerCase();

    // Multipart upload (file picker / drag-drop / Ctrl+V clipboard image / PDF)
    if (contentType.includes("multipart/form-data")) {
      const form = await req.formData();
      const board = String(form.get("board") || "moodboard");
      const file = form.get("file");
      if (!(file instanceof File)) {
        return NextResponse.json({ ok: false, error: "File tidak ditemukan." }, { status: 400 });
      }
      const sceneId = String(form.get("sceneId") || "").trim();
      if (board === "storyboard" && sceneId && !itemIdSchema.safeParse(sceneId).success) {
        return NextResponse.json({ ok: false, error: "ID scene tidak valid." }, { status: 400 });
      }
      const isSceneFrameReplace = board === "storyboard" && Boolean(sceneId);
      const saved = await saveBoardFile(id, file, !isSceneFrameReplace);
      if (!saved.ok) {
        return NextResponse.json({ ok: false, error: saved.error }, { status: 400 });
      }

      if (board === "storyboard") {
        if (sceneId) {
          const existing = getStoryboardSceneById(id, sceneId);
          if (!existing) {
            safeUnlinkLocalMedia(id, saved.url);
            return NextResponse.json({ ok: false, error: "Scene tidak ditemukan." }, { status: 404 });
          }
          const canEdit =
            existing.createdById === activeProfile.id ||
            project.picId === activeProfile.id ||
            isPrivilegedRole(activeProfile.roles ?? activeProfile.role);
          if (!canEdit) {
            safeUnlinkLocalMedia(id, saved.url);
            return NextResponse.json(
              { ok: false, error: "Anda tidak memiliki izin mengubah frame scene ini." },
              { status: 403 },
            );
          }
          const oldUrl = existing.frameUrl;
          const updated = updateStoryboardScene(id, sceneId, { frameUrl: saved.url });
          if (oldUrl && oldUrl !== saved.url) safeUnlinkLocalMedia(id, oldUrl);
          return NextResponse.json({ ok: true, scene: updated, storyboard: listStoryboardScenes(id) });
        }
        const isPdf = saved.kind === "pdf";
        const baseName = (file.name || "").replace(/\.[a-z0-9]+$/i, "").replace(/[_-]+/g, " ").trim();
        const title =
          String(form.get("title") || "").trim().slice(0, 120) ||
          baseName ||
          (isPdf ? "Dokumen Storyboard (PDF)" : "Scene Baru");
        const rawVisual = String(form.get("visual") || "").trim().slice(0, 1000);
        const rawNote = String(form.get("note") || "").trim().slice(0, 1000);
        const visual =
          rawVisual ||
          rawNote ||
          (isPdf ? "Dokumen storyboard lengkap dalam format PDF." : "Referensi frame dari gambar.");
        const rawDurationStr = String(form.get("durationSec") ?? "").trim();
        let durationSec = isPdf ? 1 : 3;
        if (rawDurationStr !== "") {
          const parsedDur = Number(rawDurationStr);
          if (!Number.isFinite(parsedDur) || parsedDur < 0 || parsedDur > MAX_SAFE_DURATION_SEC) {
            safeUnlinkLocalMedia(id, saved.url);
            return NextResponse.json({ ok: false, error: "Durasi tidak valid." }, { status: 400 });
          }
          durationSec = Math.max(0.5, parsedDur);
        }
        const parseBoolField = (name: string): boolean | undefined => {
          const v = String(form.get(name) ?? "").trim().toLowerCase();
          if (v === "true" || v === "1") return true;
          if (v === "false" || v === "0") return false;
          return undefined;
        };
        const rawSceneNum = Number(form.get("sceneNumber"));
        const rawShotNum = Number(form.get("shotNumber"));
        const rawExtInt = String(form.get("extInt") || "").toUpperCase();
        const scene = insertStoryboardScene(id, {
          title,
          durationSec,
          visual,
          onScreenText: String(form.get("onScreenText") || "").trim().slice(0, 400) || undefined,
          voiceover: String(form.get("voiceover") || "").trim().slice(0, 1000) || undefined,
          frameUrl: saved.url,
          kind: isPdf ? "pdf" : "scene",
          sceneNumber: Number.isFinite(rawSceneNum) && rawSceneNum >= 1 ? Math.floor(rawSceneNum) : undefined,
          shotNumber: Number.isFinite(rawShotNum) && rawShotNum >= 1 ? Math.floor(rawShotNum) : undefined,
          shotSize: String(form.get("shotSize") || "").trim().slice(0, 60) || undefined,
          movement: String(form.get("movement") || "").trim().slice(0, 80) || undefined,
          gear: String(form.get("gear") || "").trim().slice(0, 100) || undefined,
          location: String(form.get("location") || "").trim().slice(0, 160) || undefined,
          extInt: rawExtInt === "EXT" || rawExtInt === "INT" ? rawExtInt : undefined,
          sound: parseBoolField("sound"),
          preferred: parseBoolField("preferred"),
          status: "draft",
          createdById: activeProfile.id,
          createdBy: activeProfile.name,
          createdByAvatar: activeProfile.avatarPath || undefined,
        });
        return NextResponse.json(
          { ok: true, scene, storyboard: listStoryboardScenes(id) },
          { status: 201 },
        );
      }

      const isPdf = saved.kind === "pdf";
      const rawTitle = String(form.get("title") || "").trim();
      const baseName = (file.name || "").replace(/\.[a-z0-9]+$/i, "").replace(/[_-]+/g, " ").trim();
      const title = (rawTitle || baseName || (isPdf ? "Dokumen Moodboard (PDF)" : "Referensi Visual")).slice(0, 120);
      const note = String(form.get("note") || "").trim().slice(0, 800) || undefined;
      const item = insertMoodboardItem(id, {
        kind: isPdf ? "pdf" : "image",
        title,
        url: saved.url,
        note,
        createdById: activeProfile.id,
        createdBy: activeProfile.name,
        createdByAvatar: activeProfile.avatarPath || undefined,
      });
      return NextResponse.json(
        { ok: true, item, moodboard: listMoodboardItems(id) },
        { status: 201 },
      );
    }

    // JSON create
    let body: { board?: string; [k: string]: unknown };
    try {
      body = await req.json();
    } catch {
      return NextResponse.json({ ok: false, error: "Format JSON tidak valid." }, { status: 400 });
    }
    const board = body?.board;
    if (board === "moodboard") {
      const parsed = createMoodboardSchema.safeParse(body);
      if (!parsed.success) {
        return NextResponse.json(
          { ok: false, error: parsed.error.issues[0]?.message || "Data moodboard tidak valid." },
          { status: 400 },
        );
      }
      const d = parsed.data;
      const safeUrl = d.kind === "image" || d.kind === "link" || d.kind === "pdf" ? safeHttpUrl(d.url, id) : undefined;
      if ((d.kind === "image" || d.kind === "link" || d.kind === "pdf") && !safeUrl) {
        return NextResponse.json(
          { ok: false, error: "URL wajib diawali https:// atau http://." },
          { status: 400 },
        );
      }
      const hex = d.kind === "palette" ? safeHex(d.hex) : undefined;
      if (d.kind === "palette" && !hex) {
        return NextResponse.json(
          { ok: false, error: "Kode warna hex harus format #RRGGBB (mis. #BE2930)." },
          { status: 400 },
        );
      }
      const item = insertMoodboardItem(id, {
        kind: d.kind,
        title: d.title,
        url: safeUrl,
        hex,
        note: d.note,
        createdById: activeProfile.id,
        createdBy: activeProfile.name,
        createdByAvatar: activeProfile.avatarPath || undefined,
      });
      return NextResponse.json(
        { ok: true, item, moodboard: listMoodboardItems(id) },
        { status: 201 },
      );
    }

    if (board === "storyboard") {
      const parsed = createStoryboardSchema.safeParse(body);
      if (!parsed.success) {
        return NextResponse.json(
          { ok: false, error: parsed.error.issues[0]?.message || "Data storyboard tidak valid." },
          { status: 400 },
        );
      }
      const d = parsed.data;
      const frameUrl = d.frameUrl ? safeHttpUrl(d.frameUrl, id) : undefined;
      if (d.frameUrl && !frameUrl) {
        return NextResponse.json(
          { ok: false, error: "URL gambar frame harus diawali https:// atau http://." },
          { status: 400 },
        );
      }
      const scene = insertStoryboardScene(id, {
        title: d.title,
        durationSec: d.durationSec,
        visual: d.visual,
        onScreenText: d.onScreenText,
        voiceover: d.voiceover,
        frameUrl,
        kind: d.kind,
        sceneNumber: d.sceneNumber,
        shotNumber: d.shotNumber,
        shotSize: d.shotSize,
        movement: d.movement,
        gear: d.gear,
        location: d.location,
        extInt: d.extInt,
        sound: d.sound,
        preferred: d.preferred,
        status: d.status,
        createdById: activeProfile.id,
        createdBy: activeProfile.name,
        createdByAvatar: activeProfile.avatarPath || undefined,
      });
      return NextResponse.json(
        { ok: true, scene, storyboard: listStoryboardScenes(id) },
        { status: 201 },
      );
    }

    return NextResponse.json({ ok: false, error: "Jenis board tidak valid." }, { status: 400 });
  } catch {
    return NextResponse.json({ ok: false, error: "Gagal menyimpan item board." }, { status: 500 });
  }
}

export async function PATCH(
  req: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const activeProfile = await getActiveProfile();
    if (!activeProfile) {
      return NextResponse.json(
        { ok: false, error: "Silakan masuk ke akun terlebih dahulu." },
        { status: 401 },
      );
    }
    const { id } = await context.params;
    if (!isValidProjectId(id)) {
      return NextResponse.json({ ok: false, error: "ID proyek tidak valid." }, { status: 400 });
    }
    const project = await getProjectById(id);
    if (!project) {
      return NextResponse.json({ ok: false, error: "Ruang review tidak ditemukan." }, { status: 404 });
    }
    // ponytail: unlocked temporarily for team bulk-input even after ACC.

    let body: unknown;
    try {
      body = await req.json();
    } catch {
      return NextResponse.json({ ok: false, error: "Format JSON tidak valid." }, { status: 400 });
    }
    const parsed = patchSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { ok: false, error: parsed.error.issues[0]?.message || "Perubahan tidak valid." },
        { status: 400 },
      );
    }

    const isProjectOwner = Boolean(project.picId && project.picId === activeProfile.id);
    const privileged = isPrivilegedRole(activeProfile.roles ?? activeProfile.role);

    if (parsed.data.board === "moodboard") {
      const existing = getMoodboardItemById(id, parsed.data.id);
      if (!existing) {
        return NextResponse.json({ ok: false, error: "Item moodboard tidak ditemukan." }, { status: 404 });
      }
      // ponytail: unlocked temporarily for team bulk-input even after ACC.
      const nextUrl =
        parsed.data.url !== undefined
          ? parsed.data.url === ""
            ? ""
            : safeHttpUrl(parsed.data.url, id)
          : undefined;
      if (parsed.data.url && !nextUrl) {
        return NextResponse.json({ ok: false, error: "URL tidak valid." }, { status: 400 });
      }
      const nextHex =
        parsed.data.hex !== undefined
          ? parsed.data.hex === ""
            ? ""
            : safeHex(parsed.data.hex)
          : undefined;
      if (parsed.data.hex && !nextHex) {
        return NextResponse.json({ ok: false, error: "Kode hex harus #RRGGBB." }, { status: 400 });
      }
      updateMoodboardItem(id, parsed.data.id, {
        title: parsed.data.title,
        url: nextUrl,
        hex: nextHex,
        note: parsed.data.note,
      });
      return NextResponse.json({ ok: true, moodboard: listMoodboardItems(id) });
    }

    const existing = getStoryboardSceneById(id, parsed.data.id);
    if (!existing) {
      return NextResponse.json({ ok: false, error: "Scene tidak ditemukan." }, { status: 404 });
    }
    // ponytail: unlocked temporarily for team bulk-input even after ACC.
    if (parsed.data.move) {
      const next = moveStoryboardScene(id, parsed.data.id, parsed.data.move, Boolean(parsed.data.nonPdfOnly));
      // Apply any accompanying field edits in the same PATCH instead of silently dropping them
      const hasFieldEdit =
        parsed.data.title !== undefined ||
        parsed.data.durationSec !== undefined ||
        parsed.data.visual !== undefined ||
        parsed.data.onScreenText !== undefined ||
        parsed.data.voiceover !== undefined ||
        parsed.data.frameUrl !== undefined ||
        parsed.data.sceneNumber !== undefined ||
        parsed.data.shotNumber !== undefined ||
        parsed.data.shotSize !== undefined ||
        parsed.data.movement !== undefined ||
        parsed.data.gear !== undefined ||
        parsed.data.location !== undefined ||
        parsed.data.extInt !== undefined ||
        parsed.data.sound !== undefined ||
        parsed.data.preferred !== undefined ||
        parsed.data.status !== undefined;
      if (!hasFieldEdit) {
        return NextResponse.json({ ok: true, storyboard: next });
      }
    }
    const nextFrameUrl =
      parsed.data.frameUrl !== undefined
        ? parsed.data.frameUrl === ""
          ? ""
          : safeHttpUrl(parsed.data.frameUrl, id)
        : undefined;
    if (parsed.data.frameUrl && !nextFrameUrl) {
      return NextResponse.json({ ok: false, error: "URL frame tidak valid." }, { status: 400 });
    }
    updateStoryboardScene(id, parsed.data.id, {
      title: parsed.data.title,
      durationSec: parsed.data.durationSec,
      visual: parsed.data.visual,
      onScreenText: parsed.data.onScreenText,
      voiceover: parsed.data.voiceover,
      frameUrl: nextFrameUrl,
      sceneNumber: parsed.data.sceneNumber,
      shotNumber: parsed.data.shotNumber,
      shotSize: parsed.data.shotSize,
      movement: parsed.data.movement,
      gear: parsed.data.gear,
      location: parsed.data.location,
      extInt: parsed.data.extInt,
      sound: parsed.data.sound,
      preferred: parsed.data.preferred,
      status: parsed.data.status,
    });
    if (nextFrameUrl === "" && existing.frameUrl) {
      safeUnlinkLocalMedia(id, existing.frameUrl);
    }
    return NextResponse.json({ ok: true, storyboard: listStoryboardScenes(id) });
  } catch {
    return NextResponse.json({ ok: false, error: "Gagal memperbarui board." }, { status: 500 });
  }
}

export async function DELETE(
  req: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const activeProfile = await getActiveProfile();
    if (!activeProfile) {
      return NextResponse.json(
        { ok: false, error: "Silakan masuk ke akun terlebih dahulu." },
        { status: 401 },
      );
    }
    const { id } = await context.params;
    if (!isValidProjectId(id)) {
      return NextResponse.json({ ok: false, error: "ID proyek tidak valid." }, { status: 400 });
    }
    const project = await getProjectById(id);
    if (!project) {
      return NextResponse.json({ ok: false, error: "Ruang review tidak ditemukan." }, { status: 404 });
    }
    // ponytail: unlocked temporarily for team bulk-input even after ACC.
    const url = new URL(req.url);
    const board = url.searchParams.get("board");
    const itemId = (url.searchParams.get("itemId") || "").trim();
    if (!itemIdSchema.safeParse(itemId).success) {
      return NextResponse.json({ ok: false, error: "ID item tidak valid." }, { status: 400 });
    }

    const isProjectOwner = Boolean(project.picId && project.picId === activeProfile.id);
    const privileged = isPrivilegedRole(activeProfile.roles ?? activeProfile.role);

    if (board === "moodboard") {
      const existing = getMoodboardItemById(id, itemId);
      if (!existing) {
        return NextResponse.json({ ok: false, error: "Item tidak ditemukan." }, { status: 404 });
      }
      // ponytail: unlocked temporarily for team bulk-input even after ACC.
      deleteMoodboardItem(id, itemId);
      safeUnlinkLocalMedia(id, existing.url);
      return NextResponse.json({ ok: true, moodboard: listMoodboardItems(id) });
    }

    if (board === "storyboard") {
      const existing = getStoryboardSceneById(id, itemId);
      if (!existing) {
        return NextResponse.json({ ok: false, error: "Scene tidak ditemukan." }, { status: 404 });
      }
      // ponytail: unlocked temporarily for team bulk-input even after ACC.
      deleteStoryboardScene(id, itemId);
      safeUnlinkLocalMedia(id, existing.frameUrl);
      return NextResponse.json({ ok: true, storyboard: listStoryboardScenes(id) });
    }

    return NextResponse.json({ ok: false, error: "Parameter board tidak valid." }, { status: 400 });
  } catch {
    return NextResponse.json({ ok: false, error: "Gagal menghapus item board." }, { status: 500 });
  }
}
