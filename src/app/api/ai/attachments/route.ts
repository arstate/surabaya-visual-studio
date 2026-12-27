import { createReadStream, mkdirSync, statSync } from "node:fs";
import { writeFile } from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";
import { Readable } from "node:stream";
import { NextResponse } from "next/server";
import { getActiveProfile, isPrivilegedRole } from "@/lib/auth";
import { isPdfBuffer, isZipBuffer, sniffImageExt } from "@/lib/file-magic";
import { getAiAttachmentOwner, registerAiAttachmentOwner } from "@/lib/sqlite";
import type { ChatAttachment } from "@/types/studio";

export const dynamic = "force-dynamic";

const AI_ATTACH_ROOT = path.join(process.cwd(), "data", "ai-attachments");
const MAX_FILE_BYTES = 10 * 1024 * 1024; // 10 MB per file

const EXT_BY_MIME: Record<string, string> = {
  "image/png": ".png",
  "image/jpeg": ".jpg",
  "image/webp": ".webp",
  "image/gif": ".gif",
  "application/pdf": ".pdf",
  "text/plain": ".txt",
  "text/markdown": ".md",
  "text/csv": ".csv",
  "application/json": ".json",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": ".docx",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": ".xlsx",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation": ".pptx",
};

const TEXT_EXTS = new Set([".txt", ".md", ".csv", ".json"]);

function detectExt(file: File): string | null {
  const fromMime = EXT_BY_MIME[file.type.toLowerCase()];
  if (fromMime) return fromMime;
  const rawExt = path.extname(file.name || "").toLowerCase();
  if (Object.values(EXT_BY_MIME).includes(rawExt)) return rawExt;
  return null;
}

function inferKind(ext: string): ChatAttachment["kind"] {
  if (ext === ".png" || ext === ".jpg" || ext === ".webp" || ext === ".gif") return "image";
  if (ext === ".pdf") return "pdf";
  if (TEXT_EXTS.has(ext)) return "text";
  return "file";
}

function safeMime(ext: string, fallback: string): string {
  const map: Record<string, string> = {
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".webp": "image/webp",
    ".gif": "image/gif",
    ".pdf": "application/pdf",
    ".txt": "text/plain",
    ".md": "text/markdown",
    ".csv": "text/csv",
    ".json": "application/json",
    ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    ".xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    ".pptx": "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  };
  return map[ext] || fallback || "application/octet-stream";
}

export async function POST(req: Request) {
  try {
    const profile = await getActiveProfile();
    if (!profile) {
      return NextResponse.json(
        { ok: false, error: "Silakan masuk ke profil terlebih dahulu." },
        { status: 401 },
      );
    }

    const form = await req.formData();
    const raw = form.get("file");
    if (!(raw instanceof File)) {
      return NextResponse.json({ ok: false, error: "Berkas tidak ditemukan." }, { status: 400 });
    }
    if (raw.size === 0) {
      return NextResponse.json({ ok: false, error: "Berkas kosong." }, { status: 400 });
    }
    if (raw.size > MAX_FILE_BYTES) {
      return NextResponse.json(
        { ok: false, error: "Ukuran berkas maksimal 10 MB." },
        { status: 400 },
      );
    }

    const buf = Buffer.from(await raw.arrayBuffer());
    const sniffedImg = sniffImageExt(buf);
    const detected = detectExt(raw);
    const ext = sniffedImg ? `.${sniffedImg}` : detected;
    if (!ext) {
      return NextResponse.json(
        {
          ok: false,
          error: "Format belum didukung. Gunakan gambar, PDF, TXT, CSV, JSON, MD, atau Office.",
        },
        { status: 400 },
      );
    }

    // Magic-byte validation to block disguised HTML/JS payloads
    if (ext === ".pdf" && !isPdfBuffer(buf)) {
      return NextResponse.json(
        { ok: false, error: "Isi berkas PDF tidak valid." },
        { status: 400 },
      );
    }
    if ((ext === ".docx" || ext === ".xlsx" || ext === ".pptx") && !isZipBuffer(buf)) {
      return NextResponse.json(
        { ok: false, error: "Isi berkas Office tidak valid." },
        { status: 400 },
      );
    }
    if ((ext === ".png" || ext === ".jpg" || ext === ".webp" || ext === ".gif") && !sniffedImg) {
      return NextResponse.json(
        { ok: false, error: "Isi berkas gambar tidak valid." },
        { status: 400 },
      );
    }
    if (ext === ".json") {
      try {
        JSON.parse(buf.toString("utf8"));
      } catch {
        return NextResponse.json(
          { ok: false, error: "Isi berkas JSON tidak valid." },
          { status: 400 },
        );
      }
    }

    const kind = inferKind(ext);
    const id = `att_${Date.now().toString(36)}_${crypto.randomBytes(4).toString("hex")}`;
    const filename = `${id}${ext}`;
    mkdirSync(AI_ATTACH_ROOT, { recursive: true });
    await writeFile(path.join(AI_ATTACH_ROOT, filename), buf);

    let excerpt: string | undefined;
    if (kind === "text") {
      const txt = buf.subarray(0, 12000).toString("utf8").replace(/\u0000/g, "").trim();
      if (txt) excerpt = txt.slice(0, 4000);
    }

    const cleanName = (raw.name || `lampiran${ext}`).replace(/[\\/]/g, "_").slice(0, 120);
    const mime = safeMime(ext, raw.type);
    registerAiAttachmentOwner({
      filename,
      profileId: profile.id,
      mime,
      originalName: cleanName,
    });
    const attachment: ChatAttachment = {
      id,
      name: cleanName,
      mime,
      sizeBytes: raw.size,
      kind,
      url: `/api/ai/attachments/${filename}`,
      ...(excerpt ? { excerpt } : {}),
    };

    return NextResponse.json({ ok: true, attachment });
  } catch {
    return NextResponse.json(
      { ok: false, error: "Gagal mengunggah lampiran." },
      { status: 500 },
    );
  }
}

export async function GET(req: Request) {
  const profile = await getActiveProfile();
  if (!profile) {
    return new NextResponse("Unauthorized", { status: 401 });
  }
  const url = new URL(req.url);
  const name = url.searchParams.get("file") || "";
  if (!/^att_[a-z0-9_]+\.(png|jpg|webp|gif|pdf|txt|md|csv|json|docx|xlsx|pptx)$/i.test(name)) {
    return new NextResponse("Not found", { status: 404 });
  }
  const owner = getAiAttachmentOwner(path.basename(name));
  const privileged = isPrivilegedRole(profile.roles ?? profile.role);
  if (owner && owner.profileId !== profile.id && !privileged) {
    return new NextResponse("Forbidden", { status: 403 });
  }
  if (!owner && !privileged) {
    return new NextResponse("Forbidden", { status: 403 });
  }
  const fullPath = path.join(AI_ATTACH_ROOT, path.basename(name));
  try {
    const stat = statSync(fullPath);
    const ext = path.extname(name).toLowerCase();
    const inlineOk = ext === ".png" || ext === ".jpg" || ext === ".webp" || ext === ".gif";
    const stream = Readable.toWeb(createReadStream(fullPath)) as ReadableStream<Uint8Array>;
    const headers: Record<string, string> = {
      "Content-Type": safeMime(ext, "application/octet-stream"),
      "Content-Length": String(stat.size),
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "sandbox",
    };
    if (!inlineOk) {
      headers["Content-Disposition"] = `attachment; filename="${path.basename(name)}"`;
    }
    return new NextResponse(stream, { status: 200, headers });
  } catch {
    return new NextResponse("Not found", { status: 404 });
  }
}
