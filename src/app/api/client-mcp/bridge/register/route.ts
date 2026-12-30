import { NextResponse } from "next/server";
import { sanitizeServersMetadata, verifyAgentByBearerHeader } from "@/lib/client-mcp";
import { updateClientMcpAgentHeartbeat } from "@/lib/sqlite";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const agent = verifyAgentByBearerHeader(req.headers.get("authorization"));
  if (!agent) {
    return NextResponse.json({ ok: false, error: "Token pairing tidak valid." }, { status: 401 });
  }
  const rawText = await req.text();
  if (rawText.length > 1024 * 1024) {
    return NextResponse.json({ ok: false, error: "Payload registrasi melebihi 1 MB." }, { status: 413 });
  }
  let body: Record<string, unknown> = {};
  try {
    body = JSON.parse(rawText) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ ok: false, error: "JSON tidak valid." }, { status: 400 });
  }
  const servers = sanitizeServersMetadata(body.servers);
  const deviceInfo = typeof body.deviceInfo === "string" ? body.deviceInfo.trim().slice(0, 140) : undefined;
  updateClientMcpAgentHeartbeat(agent.id, {
    status: "online",
    servers,
    deviceInfo,
  });
  return NextResponse.json({
    ok: true,
    agentId: agent.id,
    serverCount: servers.length,
    permissions: agent.permissions,
  });
}
