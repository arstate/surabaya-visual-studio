import { NextResponse } from "next/server";
import { getActiveProfile } from "@/lib/auth";
import { isAllowedInstagramMediaUrl } from "@/lib/ig-references";
import { detectAllowedVisionMime, isAllowedVisionMediaUrl, safeFetchBytes } from "@/lib/safe-fetch";

export const dynamic = "force-dynamic";

const MAX_PROXY_MEDIA_BYTES = 10 * 1024 * 1024;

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

  const res = await safeFetchBytes(rawUrl, {
    maxBytes: MAX_PROXY_MEDIA_BYTES,
    timeoutMs: 15_000,
    allowHost: (u) => isAllowedVisionMediaUrl(u) && !u.hostname.toLowerCase().endsWith(".pinimg.com"),
  });
  if (!res.ok) {
    const status = res.error?.includes("melebihi batas") ? 413 : 502;
    return new NextResponse(res.error || "Media tidak tersedia.", { status });
  }
  const sniffedMime = detectAllowedVisionMime(res.bytes);
  if (!sniffedMime) {
    return new NextResponse("Format biner media tidak didukung.", { status: 415 });
  }
  return new NextResponse(new Uint8Array(res.bytes), {
    status: 200,
    headers: {
      "Content-Type": sniffedMime,
      "Cache-Control": "private, max-age=1800",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
