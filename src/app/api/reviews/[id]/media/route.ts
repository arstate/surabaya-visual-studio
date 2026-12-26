import { spawn } from "node:child_process";
import { createWriteStream, existsSync, mkdirSync, renameSync, statSync, unlinkSync } from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { getActiveProfile, isPrivilegedRole } from "@/lib/auth";
import { sniffImageExt, sniffVideoExt } from "@/lib/file-magic";
import { readStore, withStoreLock, writeStore } from "@/lib/store";
import type { ReviewMediaAsset } from "@/types/studio";

export const dynamic = "force-dynamic";

const MEDIA_ROOT = path.join(process.cwd(), "data", "media");
const MAX_IMAGE_BYTES = 20 * 1024 * 1024; // 20 MB per image (HD slides)
const MAX_VIDEO_BYTES = 250 * 1024 * 1024; // 250 MB per original HD Reels video
const MAX_IMAGES_PER_VERSION = 500;
const FFMPEG_BIN = existsSync("/usr/bin/ffmpeg") ? "/usr/bin/ffmpeg" : "ffmpeg";

function generateVideoPreview(inputPath: string, outputPath: string): Promise<number | null> {
  return new Promise((resolve) => {
    const tmpOut = `${outputPath}.tmp.mp4`;
    const args = [
      "-y",
      "-i",
      inputPath,
      "-vf",
      "scale='min(540,iw)':-2",
      "-c:v",
      "libx264",
      "-preset",
      "veryfast",
      "-crf",
      "27",
      "-movflags",
      "+faststart",
      "-pix_fmt",
      "yuv420p",
      "-c:a",
      "aac",
      "-b:a",
      "96k",
      "-ac",
      "2",
      tmpOut,
    ];
    let done = false;
    const finish = (size: number | null) => {
      if (done) return;
      done = true;
      resolve(size);
    };
    const proc = spawn(FFMPEG_BIN, args, { stdio: "ignore" });
    const timer = setTimeout(() => {
      try {
        proc.kill("SIGKILL");
      } catch {
        // ignore
      }
      try {
        unlinkSync(tmpOut);
      } catch {
        // ignore
      }
      finish(null);
    }, 90_000);
    proc.on("error", () => {
      clearTimeout(timer);
      finish(null);
    });
    proc.on("close", (code) => {
      clearTimeout(timer);
      if (code === 0 && existsSync(tmpOut)) {
        try {
          const origSize = statSync(inputPath).size;
          const prevSize = statSync(tmpOut).size;
          // Only keep preview when it is meaningfully smaller than the original
          if (prevSize > 0 && prevSize < origSize * 0.92) {
            renameSync(tmpOut, outputPath);
            finish(prevSize);
            return;
          }
          unlinkSync(tmpOut);
        } catch {
          try {
            unlinkSync(tmpOut);
          } catch {
            // ignore
          }
        }
      } else {
        try {
          unlinkSync(tmpOut);
        } catch {
          // ignore
        }
      }
      finish(null);
    });
  });
}

const IMAGE_EXT: Record<string, string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/jpg": "jpg",
  "image/webp": "webp",
};

const VIDEO_EXT: Record<string, string> = {
  "video/mp4": "mp4",
  "video/webm": "webm",
  "video/quicktime": "mov",
};

function safeProjectDir(projectId: string): string | null {
  if (!/^[a-z0-9][a-z0-9_-]{0,120}$/i.test(projectId)) return null;
  return path.join(MEDIA_ROOT, path.basename(projectId));
}

function safeUnlinkMedia(projectId: string, url: string) {
  const dir = safeProjectDir(projectId);
  if (!dir) return;
  const filename = path.basename(url);
  if (!/^[a-z0-9_-]+\.(png|jpg|webp|mp4|webm|mov)$/i.test(filename)) return;
  try {
    unlinkSync(path.join(dir, filename));
  } catch {
    // Ignore missing file
  }
}

async function streamFileToDiskWithSniff(
  file: File,
  isVideo: boolean,
  maxBytes: number,
  projectDir: string,
): Promise<{ ok: true; storedName: string; realExt: string; bytesWritten: number } | { ok: false; reason: "too_large" | "invalid_magic" }> {
  const tmpName = `tmp-${randomUUID()}.part`;
  const tmpPath = path.join(projectDir, tmpName);
  const ws = createWriteStream(tmpPath);
  const reader = file.stream().getReader();
  const headChunks: Buffer[] = [];
  let headBytes = 0;
  let bytesWritten = 0;
  let sniffed = false;
  let realExt: string | null = null;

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
      bytesWritten += chunk.byteLength;
      if (bytesWritten > maxBytes) {
        await reader.cancel().catch(() => {});
        cleanup();
        return { ok: false, reason: "too_large" };
      }
      if (!sniffed) {
        headChunks.push(chunk);
        headBytes += chunk.byteLength;
        if (headBytes >= 32) {
          const head = Buffer.concat(headChunks, Math.min(headBytes, 64));
          realExt = isVideo ? sniffVideoExt(head) : sniffImageExt(head);
          sniffed = true;
          if (!realExt || (realExt === "gif" && !isVideo)) {
            await reader.cancel().catch(() => {});
            cleanup();
            return { ok: false, reason: "invalid_magic" };
          }
        }
      }
      if (!ws.write(chunk)) {
        await new Promise<void>((resolve, reject) => {
          ws.once("drain", resolve);
          ws.once("error", reject);
        });
      }
    }
    if (!sniffed) {
      const head = Buffer.concat(headChunks);
      realExt = isVideo ? sniffVideoExt(head) : sniffImageExt(head);
      if (!realExt || (realExt === "gif" && !isVideo)) {
        cleanup();
        return { ok: false, reason: "invalid_magic" };
      }
    }
    await new Promise<void>((resolve, reject) => {
      ws.end((err?: Error | null) => (err ? reject(err) : resolve()));
    });
    // Clean up orphaned tmp part files on abort/error; write atomically via rename.
    const storedName = `${randomUUID()}.${realExt}`;
    const finalPath = path.join(projectDir, storedName);
    renameSync(tmpPath, finalPath);
    return { ok: true, storedName, realExt: realExt!, bytesWritten };
  } catch (err) {
    cleanup();
    throw err;
  }
}

export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const activeProfile = await getActiveProfile();
    if (!activeProfile) {
      return NextResponse.json(
        { ok: false, error: "Silakan masuk ke profil terlebih dahulu untuk mengunggah media." },
        { status: 401 },
      );
    }

    const { id } = await context.params;
    const projectDir = safeProjectDir(id);
    if (!projectDir) {
      return NextResponse.json({ ok: false, error: "ID proyek tidak valid." }, { status: 400 });
    }

    const form = await req.formData();
    const rawVersion = Number(form.get("version") || 0);
    const files = form.getAll("files").filter((f): f is File => f instanceof File && f.size > 0);
    if (files.length === 0) {
      return NextResponse.json(
        { ok: false, error: "Pilih minimal 1 gambar desain atau 1 video Reels." },
        { status: 400 },
      );
    }

    const isVideoFile = (f: File) =>
      Boolean(VIDEO_EXT[f.type.toLowerCase()]) || /\.(mp4|webm|mov)$/i.test(f.name || "");
    const isImageFile = (f: File) =>
      Boolean(IMAGE_EXT[f.type.toLowerCase()]) || /\.(png|jpe?g|webp)$/i.test(f.name || "");

    // Validate all files before writing to disk
    for (const file of files) {
      const vid = isVideoFile(file);
      if (vid) {
        if (file.size > MAX_VIDEO_BYTES) {
          return NextResponse.json(
            { ok: false, error: "Ukuran video maksimal 250 MB." },
            { status: 400 },
          );
        }
      } else if (isImageFile(file)) {
        if (file.size > MAX_IMAGE_BYTES) {
          return NextResponse.json(
            { ok: false, error: "Ukuran tiap gambar maksimal 20 MB." },
            { status: 400 },
          );
        }
      } else {
        return NextResponse.json(
          { ok: false, error: "Format harus gambar PNG/JPG/WebP atau video MP4/WebM/MOV." },
          { status: 400 },
        );
      }
    }

    // Check project exists, ownership & capacity before writing files
    const preStore = await readStore();
    const preProject = preStore.projects.find((p) => p.id === id);
    if (!preProject) {
      return NextResponse.json({ ok: false, error: "Ruang review tidak ditemukan." }, { status: 404 });
    }
    const isOwner = Boolean(preProject.picId && preProject.picId === activeProfile.id);
    if (!isOwner && !isPrivilegedRole(activeProfile.roles ?? activeProfile.role)) {
      return NextResponse.json(
        { ok: false, error: "Hanya pembuat proyek, Admin IKP, atau Reviewer yang dapat mengunggah media." },
        { status: 403 },
      );
    }
    if (preProject.status === "acc" && !isPrivilegedRole(activeProfile.roles ?? activeProfile.role)) {
      return NextResponse.json(
        { ok: false, error: "Proyek sudah di-ACC sehingga media terkunci." },
        { status: 403 },
      );
    }
    const preVer =
      (rawVersion ? preProject.versions.find((v) => v.version === rawVersion) : undefined) ??
      preProject.versions[preProject.versions.length - 1];
    if (!preVer) {
      return NextResponse.json({ ok: false, error: "Versi proyek tidak ditemukan." }, { status: 409 });
    }
    const existingCount = (preVer.media ?? []).length;
    if (existingCount + files.length > MAX_IMAGES_PER_VERSION) {
      return NextResponse.json(
        { ok: false, error: `Batas pengamanan ${MAX_IMAGES_PER_VERSION} slide per versi.` },
        { status: 400 },
      );
    }

    const replaceMode = form.get("replace") === "1";
    mkdirSync(projectDir, { recursive: true });
    const now = new Date().toISOString();
    const writtenAssets: ReviewMediaAsset[] = [];

    try {
      for (let i = 0; i < files.length; i++) {
        const file = files[i];
        const mime = file.type.toLowerCase();
        const vid = isVideoFile(file);
        const maxBytes = vid ? MAX_VIDEO_BYTES : MAX_IMAGE_BYTES;
        const streamed = await streamFileToDiskWithSniff(file, vid, maxBytes, projectDir);
        if (!streamed.ok) {
          for (const asset of writtenAssets) {
            safeUnlinkMedia(id, asset.url);
            if (asset.previewUrl) safeUnlinkMedia(id, asset.previewUrl);
          }
          if (streamed.reason === "too_large") {
            return NextResponse.json(
              {
                ok: false,
                error: vid ? "Ukuran video maksimal 250 MB." : "Ukuran tiap gambar maksimal 20 MB.",
              },
              { status: 400 },
            );
          }
          return NextResponse.json(
            {
              ok: false,
              error: vid
                ? "Isi berkas video tidak valid (harus MP4, WebM, atau MOV asli)."
                : "Isi berkas gambar tidak valid (harus PNG, JPG, atau WebP asli).",
            },
            { status: 400 },
          );
        }
        const { storedName, realExt, bytesWritten } = streamed;
        let previewUrl: string | undefined;
        let previewSizeBytes: number | undefined;
        if (vid) {
          const origPath = path.join(projectDir, storedName);
          const previewName = `${path.basename(storedName, path.extname(storedName))}_preview.mp4`;
          const previewPath = path.join(projectDir, previewName);
          const pSize = await generateVideoPreview(origPath, previewPath);
          if (pSize) {
            previewUrl = `/api/media/${encodeURIComponent(id)}/${previewName}`;
            previewSizeBytes = pSize;
          }
        }
        const safeMime =
          vid
            ? realExt === "webm"
              ? "video/webm"
              : realExt === "mov"
                ? "video/quicktime"
                : "video/mp4"
            : realExt === "jpg"
              ? "image/jpeg"
              : realExt === "webp"
                ? "image/webp"
                : "image/png";
        writtenAssets.push({
          id: `med-${randomUUID().slice(0, 8)}`,
          kind: vid ? "video" : "image",
          url: `/api/media/${encodeURIComponent(id)}/${storedName}`,
          ...(previewUrl ? { previewUrl, previewSizeBytes } : {}),
          filename: (file.name || storedName).slice(0, 120),
          mime: safeMime || mime,
          sizeBytes: bytesWritten,
          order: i + 1,
          uploadedBy: activeProfile.name,
          uploadedAt: now,
        });
      }
    } catch (writeErr) {
      for (const asset of writtenAssets) {
        safeUnlinkMedia(id, asset.url);
        if (asset.previewUrl) safeUnlinkMedia(id, asset.previewUrl);
      }
      throw writeErr;
    }

    const oldUrlsToRemove: string[] = [];
    const updated = await withStoreLock(async () => {
      const store = await readStore();
      const project = store.projects.find((p) => p.id === id);
      if (!project) return "not_found" as const;
      if (project.status === "acc" && !isPrivilegedRole(activeProfile.roles ?? activeProfile.role)) {
        return "locked" as const;
      }
      const targetVer =
        (rawVersion ? project.versions.find((v) => v.version === rawVersion) : undefined) ??
        project.versions[project.versions.length - 1];
      if (!targetVer) return "not_found" as const;

      const currentMedia = targetVer.media ?? [];
      const candidateUrls: string[] = [];
      if (replaceMode) {
        for (const old of currentMedia) {
          candidateUrls.push(old.url);
          if (old.previewUrl) candidateUrls.push(old.previewUrl);
        }
        targetVer.media = writtenAssets.map((a, idx) => ({ ...a, order: idx + 1 }));
      } else {
        if (currentMedia.length + writtenAssets.length > MAX_IMAGES_PER_VERSION) {
          return "too_many" as const;
        }
        const merged = [...currentMedia, ...writtenAssets];
        targetVer.media = merged.map((a, idx) => ({ ...a, order: idx + 1 }));
      }

      // Only unlink physical files once NO version in the project references them
      for (const cand of candidateUrls) {
        const stillUsed = project.versions.some((v) =>
          v.media?.some((m) => m.url === cand || m.previewUrl === cand),
        );
        if (!stillUsed) oldUrlsToRemove.push(cand);
      }

      project.updatedAt = now;
      await writeStore(store);
      return project;
    });

    if (updated === "not_found") {
      for (const asset of writtenAssets) {
        safeUnlinkMedia(id, asset.url);
        if (asset.previewUrl) safeUnlinkMedia(id, asset.previewUrl);
      }
      return NextResponse.json({ ok: false, error: "Ruang review tidak ditemukan." }, { status: 404 });
    }
    if (updated === "locked") {
      for (const asset of writtenAssets) {
        safeUnlinkMedia(id, asset.url);
        if (asset.previewUrl) safeUnlinkMedia(id, asset.previewUrl);
      }
      return NextResponse.json(
        { ok: false, error: "Proyek sudah di-ACC sehingga media terkunci." },
        { status: 403 },
      );
    }
    if (updated === "too_many") {
      for (const asset of writtenAssets) {
        safeUnlinkMedia(id, asset.url);
        if (asset.previewUrl) safeUnlinkMedia(id, asset.previewUrl);
      }
      return NextResponse.json(
        { ok: false, error: `Batas pengamanan ${MAX_IMAGES_PER_VERSION} slide gambar per versi.` },
        { status: 400 },
      );
    }
    for (const oldUrl of oldUrlsToRemove) safeUnlinkMedia(id, oldUrl);

    return NextResponse.json({ ok: true, project: updated, uploaded: writtenAssets }, { status: 201 });
  } catch {
    return NextResponse.json(
      { ok: false, error: "Gagal mengunggah file media desain/Reels." },
      { status: 500 },
    );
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
        { ok: false, error: "Silakan masuk ke profil terlebih dahulu." },
        { status: 401 },
      );
    }

    const { id } = await context.params;
    if (!safeProjectDir(id)) {
      return NextResponse.json({ ok: false, error: "ID proyek tidak valid." }, { status: 400 });
    }
    const url = new URL(req.url);
    const assetId = (url.searchParams.get("assetId") || "").trim();
    const rawVersion = Number(url.searchParams.get("version") || 0);
    if (!assetId) {
      return NextResponse.json({ ok: false, error: "ID file tidak valid." }, { status: 400 });
    }

    let removedUrls: string[] = [];
    const result = await withStoreLock(async () => {
      const store = await readStore();
      const project = store.projects.find((p) => p.id === id);
      if (!project) return "not_found" as const;
      const isOwner = Boolean(project.picId && project.picId === activeProfile.id);
      if (!isOwner && !isPrivilegedRole(activeProfile.roles ?? activeProfile.role)) {
        return "forbidden" as const;
      }
      if (project.status === "acc" && !isPrivilegedRole(activeProfile.roles ?? activeProfile.role)) {
        return "locked" as const;
      }
      const targetVer =
        (rawVersion ? project.versions.find((v) => v.version === rawVersion) : undefined) ??
        project.versions[project.versions.length - 1];
      if (!targetVer || !Array.isArray(targetVer.media)) return project;

      const idx = targetVer.media.findIndex((m) => m.id === assetId);
      if (idx === -1) return project;
      const removed = targetVer.media[idx];
      const candidates = [removed.url, ...(removed.previewUrl ? [removed.previewUrl] : [])];
      targetVer.media.splice(idx, 1);
      targetVer.media = targetVer.media.map((a, i) => ({ ...a, order: i + 1 }));
      removedUrls = candidates.filter(
        (cand) => !project.versions.some((v) => v.media?.some((m) => m.url === cand || m.previewUrl === cand)),
      );
      project.updatedAt = new Date().toISOString();
      await writeStore(store);
      return project;
    });

    if (result === "not_found") {
      return NextResponse.json({ ok: false, error: "Ruang review tidak ditemukan." }, { status: 404 });
    }
    if (result === "forbidden") {
      return NextResponse.json(
        { ok: false, error: "Hanya pembuat proyek, Admin IKP, atau Reviewer yang dapat menghapus media." },
        { status: 403 },
      );
    }
    if (result === "locked") {
      return NextResponse.json(
        { ok: false, error: "Proyek sudah di-ACC sehingga media terkunci." },
        { status: 403 },
      );
    }
    for (const u of removedUrls) safeUnlinkMedia(id, u);
    return NextResponse.json({ ok: true, project: result });
  } catch {
    return NextResponse.json({ ok: false, error: "Gagal menghapus file media." }, { status: 500 });
  }
}
