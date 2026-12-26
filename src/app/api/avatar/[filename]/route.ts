import { readFileSync } from "node:fs";
import path from "node:path";
import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

const AVATAR_DIR = path.join(process.cwd(), "data", "avatars");

const MIME_MAP: Record<string, string> = {
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".webp": "image/webp",
};

export async function GET(
  _req: Request,
  context: { params: Promise<{ filename: string }> },
) {
  const { filename } = await context.params;
  if (!/^[a-z0-9-]+\.(png|jpg|webp)$/i.test(filename)) {
    return new NextResponse("Not found", { status: 404 });
  }
  const fullPath = path.join(AVATAR_DIR, path.basename(filename));
  try {
    const buf = readFileSync(fullPath);
    const ext = path.extname(filename).toLowerCase();
    return new NextResponse(buf, {
      status: 200,
      headers: {
        "Content-Type": MIME_MAP[ext] || "application/octet-stream",
        "Cache-Control": "public, max-age=86400, immutable",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch {
    return new NextResponse("Not found", { status: 404 });
  }
}
