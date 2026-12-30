import { readFile } from "node:fs/promises";
import path from "node:path";
import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

const PLUGIN_ROOT = path.join(process.cwd(), "public", "assets", "figma-plugin");

export async function GET() {
  try {
    const [manifest, codeJs, uiHtml] = await Promise.all([
      readFile(path.join(PLUGIN_ROOT, "manifest.json"), "utf8"),
      readFile(path.join(PLUGIN_ROOT, "dist", "code.js"), "utf8"),
      readFile(path.join(PLUGIN_ROOT, "dist", "ui.html"), "utf8"),
    ]);
    return NextResponse.json({
      ok: true,
      files: {
        "manifest.json": manifest,
        "dist/code.js": codeJs,
        "dist/ui.html": uiHtml,
      },
    });
  } catch {
    return NextResponse.json(
      { ok: false, error: "Bundle plugin Figma tidak ditemukan di server." },
      { status: 404 },
    );
  }
}
