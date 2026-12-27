import { NextResponse } from "next/server";
import { z } from "zod";
import { getActiveProfile } from "@/lib/auth";
import { isAllowedInstagramMediaUrl } from "@/lib/ig-references";
import { buildZipBuffer, type ZipEntryInput } from "@/lib/zip-builder";

export const dynamic = "force-dynamic";

const downloadSchema = z.object({
  code: z.string().trim().min(1).max(80),
  username: z.string().trim().min(1).max(60),
  title: z.string().trim().max(200).optional(),
  caption: z.string().max(4000).optional(),
  mediaType: z.enum(["reel", "carousel", "photo"]),
  slides: z
    .array(
      z.object({
        mediaType: z.enum(["image", "video"]),
        url: z.string().url(),
      }),
    )
    .min(1)
    .max(20),
});

function inferExtFromMime(mime: string, fallbackType: "image" | "video"): string {
  const m = mime.toLowerCase();
  if (m.includes("mp4") || m.includes("video")) return "mp4";
  if (m.includes("webp")) return "webp";
  if (m.includes("png")) return "png";
  return fallbackType === "video" ? "mp4" : "jpg";
}

async function fetchMediaBytes(url: string): Promise<{ buf: Buffer; mime: string } | null> {
  if (!isAllowedInstagramMediaUrl(url)) return null;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 18000);
  try {
    const res = await fetch(url, { signal: ctrl.signal });
    if (!res.ok) return null;
    const mime = res.headers.get("content-type") || "application/octet-stream";
    const buf = Buffer.from(await res.arrayBuffer());
    return { buf, mime };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export async function POST(req: Request) {
  const activeProfile = await getActiveProfile();
  if (!activeProfile) {
    return NextResponse.json({ ok: false, error: "Silakan masuk ke profil terlebih dahulu." }, { status: 401 });
  }

  const body = await req.json().catch(() => null);
  const parsed = downloadSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ ok: false, error: "Data unduhan tidak valid." }, { status: 400 });
  }

  const { code, username, caption, mediaType, slides } = parsed.data;
  const safeBase = `${username.replace(/[^a-zA-Z0-9._-]/g, "")}-${code.replace(/[^a-zA-Z0-9_-]/g, "")}`;

  // Single slide (Reels / single video / single photo) -> direct file
  if (slides.length === 1 && mediaType !== "carousel") {
    const target = slides[0];
    const fetched = await fetchMediaBytes(target.url);
    if (!fetched) {
      return NextResponse.json({ ok: false, error: "Media tidak dapat diunduh dari Instagram." }, { status: 502 });
    }
    const ext = inferExtFromMime(fetched.mime, target.mediaType);
    const filename = `${safeBase}.${ext}`;
    return new NextResponse(new Uint8Array(fetched.buf), {
      status: 200,
      headers: {
        "Content-Type": fetched.mime,
        "Content-Disposition": `attachment; filename="${filename}"`,
      },
    });
  }

  // Carousel / multi-slide / motion feed -> ZIP bundle
  const entries: ZipEntryInput[] = [];
  const fetchedSlides = await Promise.all(
    slides.map(async (s, i) => {
      const f = await fetchMediaBytes(s.url);
      if (!f) return null;
      const ext = inferExtFromMime(f.mime, s.mediaType);
      return {
        name: `slide-${String(i + 1).padStart(2, "0")}.${ext}`,
        data: f.buf,
      };
    }),
  );

  for (const item of fetchedSlides) {
    if (item) entries.push(item);
  }
  if (entries.length === 0) {
    return NextResponse.json({ ok: false, error: "Tidak ada slide yang bisa diunduh." }, { status: 502 });
  }

  if (caption) {
    entries.push({
      name: "caption.txt",
      data: Buffer.from(`@${username}\n\n${caption}\n`, "utf8"),
    });
  }

  const zipBuf = buildZipBuffer(entries);
  return new NextResponse(new Uint8Array(zipBuf), {
    status: 200,
    headers: {
      "Content-Type": "application/zip",
      "Content-Disposition": `attachment; filename="${safeBase}-slides.zip"`,
    },
  });
}
