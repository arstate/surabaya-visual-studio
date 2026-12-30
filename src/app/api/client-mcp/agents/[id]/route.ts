import { NextResponse } from "next/server";
import { z } from "zod";
import { getActiveProfile } from "@/lib/auth";
import { disconnectAgentStream, pushAgentEvent, resolvePendingApprovalsForAgent } from "@/lib/client-mcp";
import {
  deleteClientMcpAgentForProfile,
  getClientMcpAgentByIdForProfile,
  updateClientMcpAgentMeta,
} from "@/lib/sqlite";

export const dynamic = "force-dynamic";

const patchSchema = z.object({
  label: z.string().trim().min(2).max(80).optional(),
  permissions: z
    .object({
      read: z.boolean().optional(),
      write: z.boolean().optional(),
      edit: z.boolean().optional(),
      shell: z.boolean().optional(),
      mode: z.enum(["strict", "free"]).optional(),
    })
    .optional(),
});

export async function PATCH(
  req: Request,
  ctx: { params: Promise<{ id: string }> },
) {
  const profile = await getActiveProfile();
  if (!profile) {
    return NextResponse.json({ ok: false, error: "Sesi belum aktif." }, { status: 401 });
  }
  const { id } = await ctx.params;
  const existing = getClientMcpAgentByIdForProfile(id, profile.id);
  if (!existing) {
    return NextResponse.json({ ok: false, error: "Perangkat tidak ditemukan." }, { status: 404 });
  }
  const body = await req.json().catch(() => ({}));
  const parsed = patchSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ ok: false, error: "Payload pembaruan tidak valid." }, { status: 400 });
  }
  const nextPerms = parsed.data.permissions
    ? {
        read: parsed.data.permissions.read ?? existing.permissions.read,
        write: parsed.data.permissions.write ?? existing.permissions.write,
        edit: parsed.data.permissions.edit ?? existing.permissions.edit,
        shell: parsed.data.permissions.shell ?? existing.permissions.shell,
        mode: parsed.data.permissions.mode ?? existing.permissions.mode,
      }
    : undefined;
  const updated = updateClientMcpAgentMeta(id, profile.id, {
    label: parsed.data.label,
    permissions: nextPerms,
  });
  if (nextPerms) {
    if (nextPerms.mode === "free") {
      resolvePendingApprovalsForAgent(id, true);
    }
    pushAgentEvent(id, {
      type: "permissions_updated",
      permissions: nextPerms,
      ts: new Date().toISOString(),
    });
  }
  return NextResponse.json({ ok: true, agent: updated });
}

export async function DELETE(
  _req: Request,
  ctx: { params: Promise<{ id: string }> },
) {
  const profile = await getActiveProfile();
  if (!profile) {
    return NextResponse.json({ ok: false, error: "Sesi belum aktif." }, { status: 401 });
  }
  const { id } = await ctx.params;
  const existing = getClientMcpAgentByIdForProfile(id, profile.id);
  if (!existing) {
    return NextResponse.json({ ok: false, error: "Perangkat tidak ditemukan." }, { status: 404 });
  }
  disconnectAgentStream(id);
  deleteClientMcpAgentForProfile(id, profile.id);
  return NextResponse.json({ ok: true, deletedId: id });
}
