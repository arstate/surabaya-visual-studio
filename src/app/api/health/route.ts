import { NextResponse } from "next/server";
import { getActiveProfile } from "@/lib/auth";
import { checkAiHealth, listAiModelCapabilities } from "@/lib/ai";
import { readStore } from "@/lib/store";

export const dynamic = "force-dynamic";

export async function GET() {
  const [ai, store, modelCaps, activeProfile] = await Promise.all([
    checkAiHealth(),
    readStore(),
    listAiModelCapabilities(),
    getActiveProfile(),
  ]);
  return NextResponse.json({
    ok: true,
    ai,
    modelCaps,
    projectCount: store.projects.length,
    ...(activeProfile
      ? { settings: store.settings }
      : {
          settings: {
            preferredAiMode: store.settings.preferredAiMode,
          },
        }),
  });
}
