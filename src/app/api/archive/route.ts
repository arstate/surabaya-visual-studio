import { NextResponse } from "next/server";
import { getArchivePosts } from "@/lib/store";
import { readFeedFromSqlite } from "@/lib/sqlite";
import { fetchRadarIssues } from "@/lib/radar-rss";
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const [fallbackPosts, radar] = await Promise.all([
      getArchivePosts(),
      fetchRadarIssues(),
    ]);
    const dbPosts = readFeedFromSqlite().posts;
    const posts = dbPosts.length > 0 ? dbPosts : fallbackPosts;
    return NextResponse.json({
      ok: true,
      posts,
      radarIssues: radar.issues,
      radarSource: radar.source,
      radarFetchedAt: radar.fetchedAt,
    });
  } catch {
    return NextResponse.json({ ok: false, error: "Gagal memuat arsip & radar." }, { status: 500 });
  }
}
