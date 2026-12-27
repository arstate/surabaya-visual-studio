import { NextResponse } from "next/server";
import { getActiveProfile } from "@/lib/auth";
import { IG_REF_PRESETS, fetchIgReferencePosts } from "@/lib/ig-references";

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
  const username = (searchParams.get("username") || "").trim().slice(0, 40);
  const query = (searchParams.get("q") || "").trim().slice(0, 80);
  const sort = searchParams.get("sort") === "latest" ? "latest" : "trending";
  const refresh = searchParams.get("refresh") === "1";

  const data = await fetchIgReferencePosts({ username, query, sort, refresh });
  return NextResponse.json({
    ...data,
    presets: IG_REF_PRESETS,
  });
}
