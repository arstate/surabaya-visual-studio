import { NextResponse } from "next/server";
import { fetchRadarIssues } from "@/lib/radar-rss";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const refresh = searchParams.get("refresh") === "1";
  const query = (searchParams.get("q") || "").trim().slice(0, 80);

  const data = await fetchRadarIssues({ forceRefresh: refresh, query });
  return NextResponse.json(data);
}
