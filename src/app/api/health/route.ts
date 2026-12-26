import { NextResponse } from "next/server";
import { checkAiHealth, listAiModelCapabilities } from "@/lib/ai";
import { readStore } from "@/lib/store";

export const dynamic = "force-dynamic";

export async function GET() {
  const [ai, store, modelCaps] = await Promise.all([
    checkAiHealth(),
    readStore(),
    listAiModelCapabilities(),
  ]);
  return NextResponse.json({
    ok: true,
    ai,
    modelCaps,
    projectCount: store.projects.length,
    settings: store.settings,
  });
}
