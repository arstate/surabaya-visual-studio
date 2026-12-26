import { NextResponse } from "next/server";
import { getActiveProfile, isPrivilegedRole } from "@/lib/auth";
import { computeFeedAnalytics, fetchSurabayaAllFeeds } from "@/lib/meta-ig";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const activeProfile = await getActiveProfile();
  if (!activeProfile) {
    return NextResponse.json(
      { ok: false, error: "Silakan masuk ke profil terlebih dahulu." },
      { status: 401 },
    );
  }
  const { searchParams } = new URL(req.url);
  const refresh = searchParams.get("refresh") === "1";
  if (refresh && !isPrivilegedRole(activeProfile.role)) {
    return NextResponse.json(
      { ok: false, error: "Hanya Admin IKP atau Reviewer / Atasan yang dapat menyegarkan data Instagram." },
      { status: 403 },
    );
  }
  const month = (searchParams.get("month") || "").trim();
  const limitParam = Number(searchParams.get("limit") || "200");
  const limit = Number.isFinite(limitParam) ? limitParam : 200;

  const data = await fetchSurabayaAllFeeds({ forceRefresh: refresh, limit });
  if (/^\d{4}-\d{2}$/.test(month)) {
    const filtered = data.posts.filter((p) => (p.date || "").startsWith(month));
    return NextResponse.json({
      ...data,
      month,
      posts: filtered,
      analytics: computeFeedAnalytics(filtered, data.followers),
    });
  }
  return NextResponse.json(data);
}
