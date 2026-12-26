import { createReadStream, statSync } from "node:fs";
import path from "node:path";
import { Readable } from "node:stream";
import { NextResponse } from "next/server";
import { getActiveProfile } from "@/lib/auth";

export const dynamic = "force-dynamic";

const HANDOFF_ZIP = path.join(process.cwd(), "data", "handoff", "svs-asets-23-proyek.zip");

// ponytail: single authenticated zip endpoint for Fadhil's agent to sync all 23 Markdown asset packs + project-map.json + logos.
export async function GET() {
  const activeProfile = await getActiveProfile();
  if (!activeProfile) {
    return NextResponse.json(
      { ok: false, error: "Silakan login terlebih dahulu (POST /api/auth/session)." },
      { status: 401 },
    );
  }
  let stat;
  try {
    stat = statSync(HANDOFF_ZIP);
  } catch {
    return NextResponse.json({ ok: false, error: "Paket handoff belum tersedia." }, { status: 404 });
  }
  const stream = createReadStream(HANDOFF_ZIP);
  return new NextResponse(Readable.toWeb(stream) as ReadableStream, {
    status: 200,
    headers: {
      "Content-Type": "application/zip",
      "Content-Length": String(stat.size),
      "Content-Disposition": 'attachment; filename="svs-asets-23-proyek.zip"',
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
