import { NextResponse } from "next/server";
import {
  LOCAL_MCP_MAX_RESULT_BYTES,
  resolvePendingRpc,
  verifyAgentByBearerHeader,
  type LocalMcpImagePart,
} from "@/lib/client-mcp";

export const dynamic = "force-dynamic";

const ALLOWED_IMAGE_MIMES = new Set(["image/png", "image/jpeg", "image/webp", "image/gif"]);

export async function POST(req: Request) {
  const agent = verifyAgentByBearerHeader(req.headers.get("authorization"));
  if (!agent) {
    return NextResponse.json({ ok: false, error: "Token pairing tidak valid." }, { status: 401 });
  }

  // Explicit streamed body cap of 8 MB for screenshots / large tool responses
  const contentLength = Number(req.headers.get("content-length") || "0");
  if (Number.isFinite(contentLength) && contentLength > LOCAL_MCP_MAX_RESULT_BYTES) {
    return NextResponse.json({ ok: false, error: "Ukuran hasil tool melebihi 8 MB." }, { status: 413 });
  }
  const buf = await req.arrayBuffer();
  if (buf.byteLength > LOCAL_MCP_MAX_RESULT_BYTES) {
    return NextResponse.json({ ok: false, error: "Ukuran hasil tool melebihi 8 MB." }, { status: 413 });
  }

  let body: Record<string, unknown>;
  try {
    body = JSON.parse(new TextDecoder().decode(buf)) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ ok: false, error: "JSON hasil tidak valid." }, { status: 400 });
  }

  const callId = typeof body.callId === "string" ? body.callId.trim() : "";
  if (!callId) {
    return NextResponse.json({ ok: false, error: "callId wajib diisi." }, { status: 400 });
  }

  const ok = body.ok !== false;
  const errorMsg = typeof body.error === "string" ? body.error.slice(0, 1200) : undefined;
  const rawImages = Array.isArray(body.images) ? body.images : [];
  const images: LocalMcpImagePart[] = rawImages.slice(0, 4).flatMap((im) => {
    if (!im || typeof im !== "object") return [];
    const obj = im as Record<string, unknown>;
    const mimeType = String(obj.mimeType || "").trim().toLowerCase();
    const dataBase64 = String(obj.dataBase64 || "").trim();
    if (!ALLOWED_IMAGE_MIMES.has(mimeType) || !dataBase64) return [];
    if (dataBase64.length > 6 * 1024 * 1024) return [];
    return [
      {
        mimeType,
        dataBase64,
        label: typeof obj.label === "string" ? obj.label.slice(0, 80) : undefined,
      },
    ];
  });

  const matched = resolvePendingRpc(agent.id, callId, {
    ok,
    result: body.result,
    error: errorMsg,
    images: images.length > 0 ? images : undefined,
  });

  if (!matched) {
    return NextResponse.json(
      { ok: false, error: "callId tidak ditemukan atau sudah timeout." },
      { status: 404 },
    );
  }
  return NextResponse.json({ ok: true });
}
