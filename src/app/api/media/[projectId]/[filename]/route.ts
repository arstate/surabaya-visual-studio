import { getActiveProfile } from "@/lib/auth";
import { createReadStream, statSync } from "node:fs";
import path from "node:path";
import { Readable } from "node:stream";
import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

const MEDIA_ROOT = path.join(process.cwd(), "data", "media");

const MIME_MAP: Record<string, string> = {
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".webp": "image/webp",
  ".gif": "image/gif",
  ".pdf": "application/pdf",
  ".mp4": "video/mp4",
  ".webm": "video/webm",
  ".mov": "video/quicktime",
};

export async function GET(
  req: Request,
  context: { params: Promise<{ projectId: string; filename: string }> },
) {
  const activeProfile = await getActiveProfile();
  if (!activeProfile) {
    return new NextResponse("Unauthorized", { status: 401 });
  }
  const { projectId, filename } = await context.params;
  if (
    !/^[a-z0-9][a-z0-9_-]{0,120}$/i.test(projectId) ||
    !/^[a-z0-9_-]+\.(png|jpg|webp|gif|pdf|mp4|webm|mov)$/i.test(filename)
  ) {
    return new NextResponse("Not found", { status: 404 });
  }

  const fullPath = path.join(MEDIA_ROOT, path.basename(projectId), path.basename(filename));
  const ext = path.extname(filename).toLowerCase();
  const contentType = MIME_MAP[ext] || "application/octet-stream";
  const url = new URL(req.url);
  const forceDownload = url.searchParams.get("download") === "1";
  const rawName = (url.searchParams.get("name") || filename).replace(/[^a-zA-Z0-9._ -]/g, "_").slice(0, 120);
  const baseHeaders: Record<string, string> = {
    "Content-Type": contentType,
    "Accept-Ranges": "bytes",
    "Cache-Control": "private, max-age=86400",
    "X-Content-Type-Options": "nosniff",
  };
  if (ext === ".pdf" && !forceDownload) {
    baseHeaders["Content-Disposition"] = `inline; filename="${rawName}"`;
    baseHeaders["Content-Security-Policy"] = "sandbox";
  }
  if (forceDownload) {
    baseHeaders["Content-Disposition"] = `attachment; filename="${rawName}"`;
  }

  let stat;
  try {
    stat = statSync(fullPath);
  } catch {
    return new NextResponse("Not found", { status: 404 });
  }

  const fileSize = stat.size;
  const range = req.headers.get("range");
  if (range && !forceDownload) {
    const match = /^bytes=(\d*)-(\d*)$/.exec(range.trim());
    if (!match) {
      return new NextResponse("Invalid range", {
        status: 416,
        headers: { "Content-Range": `bytes */${fileSize}` },
      });
    }
    const start = match[1] ? Number(match[1]) : 0;
    const end = match[2] ? Math.min(Number(match[2]), fileSize - 1) : fileSize - 1;
    if (!Number.isFinite(start) || !Number.isFinite(end) || start > end || start >= fileSize) {
      return new NextResponse("Range not satisfiable", {
        status: 416,
        headers: { "Content-Range": `bytes */${fileSize}` },
      });
    }
    const nodeStream = createReadStream(fullPath, { start, end });
    const webStream = Readable.toWeb(nodeStream) as ReadableStream<Uint8Array>;
    return new NextResponse(webStream, {
      status: 206,
      headers: {
        ...baseHeaders,
        "Content-Range": `bytes ${start}-${end}/${fileSize}`,
        "Content-Length": String(end - start + 1),
      },
    });
  }

  const nodeStream = createReadStream(fullPath);
  const webStream = Readable.toWeb(nodeStream) as ReadableStream<Uint8Array>;
  return new NextResponse(webStream, {
    status: 200,
    headers: {
      ...baseHeaders,
      "Content-Length": String(fileSize),
    },
  });
}
