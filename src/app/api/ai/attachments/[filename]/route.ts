import { createReadStream, statSync } from "node:fs";
import path from "node:path";
import { Readable } from "node:stream";
import { NextResponse } from "next/server";
import { getActiveProfile, isPrivilegedRole } from "@/lib/auth";
import { getAiAttachmentOwner } from "@/lib/sqlite";

export const dynamic = "force-dynamic";

const AI_ATTACH_ROOT = path.join(process.cwd(), "data", "ai-attachments");

const MIME_MAP: Record<string, string> = {
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".webp": "image/webp",
  ".gif": "image/gif",
  ".pdf": "application/pdf",
  ".txt": "text/plain; charset=utf-8",
  ".md": "text/markdown; charset=utf-8",
  ".csv": "text/csv; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  ".xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  ".pptx": "application/vnd.openxmlformats-officedocument.presentationml.presentation",
};

// Only raster images render inline; PDFs/Office/text always download to avoid browser XSS/script execution
const INLINE_EXTS = new Set([".png", ".jpg", ".webp", ".gif"]);

export async function GET(
  req: Request,
  context: { params: Promise<{ filename: string }> },
) {
  const profile = await getActiveProfile();
  if (!profile) {
    return new NextResponse("Unauthorized", { status: 401 });
  }
  const { filename } = await context.params;
  if (!/^att_[a-z0-9_]+\.(png|jpg|webp|gif|pdf|txt|md|csv|json|docx|xlsx|pptx)$/i.test(filename)) {
    return new NextResponse("Not found", { status: 404 });
  }
  const safeName = path.basename(filename);
  const owner = getAiAttachmentOwner(safeName);
  const privileged = isPrivilegedRole(profile.roles ?? profile.role);
  if ((!owner || owner.profileId !== profile.id) && !privileged) {
    return new NextResponse("Forbidden", { status: 403 });
  }

  const fullPath = path.join(AI_ATTACH_ROOT, safeName);
  const ext = path.extname(filename).toLowerCase();
  const contentType = MIME_MAP[ext] || "application/octet-stream";
  const url = new URL(req.url);
  const forceDownload = url.searchParams.get("download") === "1" || !INLINE_EXTS.has(ext);
  const rawName = (url.searchParams.get("name") || filename)
    .replace(/[^a-zA-Z0-9._ -]/g, "_")
    .slice(0, 120);

  let stat;
  try {
    stat = statSync(fullPath);
  } catch {
    return new NextResponse("Not found", { status: 404 });
  }

  const headers: Record<string, string> = {
    "Content-Type": contentType,
    "Content-Length": String(stat.size),
    "Cache-Control": "private, max-age=86400",
    "X-Content-Type-Options": "nosniff",
    "Content-Security-Policy": "sandbox",
  };
  if (forceDownload) {
    headers["Content-Disposition"] = `attachment; filename="${rawName}"`;
  }

  const nodeStream = createReadStream(fullPath);
  const webStream = Readable.toWeb(nodeStream) as ReadableStream<Uint8Array>;
  return new NextResponse(webStream, { status: 200, headers });
}
