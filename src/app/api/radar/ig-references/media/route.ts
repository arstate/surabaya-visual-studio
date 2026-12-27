import { NextResponse } from "next/server";
import { getActiveProfile } from "@/lib/auth";
import { isAllowedInstagramMediaUrl } from "@/lib/ig-references";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const activeProfile = await getActiveProfile();
  if (!activeProfile) {
    return new NextResponse("Silakan masuk ke profil terlebih dahulu.", { status: 401 });
  }

  const { searchParams } = new URL(req.url);
  const rawUrl = searchParams.get("url") || "";
  if (!rawUrl || !isAllowedInstagramMediaUrl(rawUrl)) {
    return new NextResponse("URL media tidak valid.", { status: 400 });
  }

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 15000);
  try {
    const res = await fetch(rawUrl, {
      signal: ctrl.signal,
      headers: {
        "User-Agent": "Mozilla/5.0 (compatible; SurabayaVisualStudio/1.0)",
      },
    });
    if (!res.ok) {
      return new NextResponse("Media tidak tersedia.", { status: 502 });
    }
    const contentType = res.headers.get("content-type") || "application/octet-stream";
    if (!contentType.startsWith("image/") && !contentType.startsWith("video/")) {
      return new NextResponse("Tipe media tidak didukung.", { status: 415 });
    }
    const data = await res.arrayBuffer();
    return new NextResponse(data, {
      status: 200,
      headers: {
        "Content-Type": contentType,
        "Cache-Control": "private, max-age=1800",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch {
    return new NextResponse("Gagal memuat media.", { status: 504 });
  } finally {
    clearTimeout(timer);
  }
}
