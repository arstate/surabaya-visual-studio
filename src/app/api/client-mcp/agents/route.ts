import { NextResponse } from "next/server";
import { z } from "zod";
import { getActiveProfile } from "@/lib/auth";
import {
  generatePairingToken,
  getPendingApprovalsForProfile,
  listAgentsWithLiveStatus,
} from "@/lib/client-mcp";
import { insertClientMcpAgent } from "@/lib/sqlite";

export const dynamic = "force-dynamic";

const createSchema = z.object({
  label: z.string().trim().min(2).max(80).default("Local MCP Hub"),
});

export async function GET() {
  const profile = await getActiveProfile();
  if (!profile) {
    return NextResponse.json({ ok: false, error: "Silakan masuk ke profil terlebih dahulu." }, { status: 401 });
  }
  const agents = listAgentsWithLiveStatus(profile.id);
  const approvals = getPendingApprovalsForProfile(profile.id);
  return NextResponse.json({ ok: true, agents, approvals });
}

export async function POST(req: Request) {
  const profile = await getActiveProfile();
  if (!profile) {
    return NextResponse.json({ ok: false, error: "Silakan masuk ke profil terlebih dahulu." }, { status: 401 });
  }
  const body = await req.json().catch(() => ({}));
  const parsed = createSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ ok: false, error: "Nama perangkat tidak valid (2-80 karakter)." }, { status: 400 });
  }
  const { token, tokenHash } = generatePairingToken();
  const id = `mcp_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const agent = insertClientMcpAgent({
    id,
    profileId: profile.id,
    label: parsed.data.label,
    tokenHash,
  });
  return NextResponse.json({
    ok: true,
    agent,
    token,
    warning: "Simpan token ini — hanya ditampilkan sekali.",
  });
}
