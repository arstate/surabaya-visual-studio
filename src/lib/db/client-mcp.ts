import "server-only";
import { getDb } from "./connection";

export interface LocalMcpPermissions {
  read: boolean;
  write: boolean;
  edit: boolean;
  shell: boolean;
  mode: "strict" | "free";
}

export interface LocalMcpToolMeta {
  name: string;
  description: string;
  inputSchema?: Record<string, unknown>;
}

export interface LocalMcpServerMeta {
  name: string;
  transport: "figma-bridge" | "workspace" | "stdio" | "http" | "sse";
  enabled: boolean;
  online: boolean;
  risky?: boolean;
  toolCount: number;
  tools: LocalMcpToolMeta[];
}

export interface ClientMcpAgentRow {
  id: string;
  profileId: string;
  label: string;
  tokenHash: string;
  servers: LocalMcpServerMeta[];
  permissions: LocalMcpPermissions;
  status: "online" | "offline";
  deviceInfo: string;
  lastSeenAt: string;
  createdAt: string;
}

export interface PublicClientMcpAgent {
  id: string;
  profileId: string;
  label: string;
  servers: LocalMcpServerMeta[];
  permissions: LocalMcpPermissions;
  status: "online" | "offline";
  deviceInfo: string;
  lastSeenAt: string;
  createdAt: string;
}

export const DEFAULT_LOCAL_MCP_PERMISSIONS: LocalMcpPermissions = {
  read: true,
  write: false,
  edit: false,
  shell: false,
  mode: "strict",
};

const ONLINE_TTL_MS = 40_000;

function parsePermissions(raw: string): LocalMcpPermissions {
  try {
    const p = JSON.parse(raw) as Partial<LocalMcpPermissions>;
    return {
      read: p.read !== false,
      write: p.write === true,
      edit: p.edit === true,
      shell: p.shell === true,
      mode: p.mode === "free" ? "free" : "strict",
    };
  } catch {
    return { ...DEFAULT_LOCAL_MCP_PERMISSIONS };
  }
}

function parseServers(raw: string): LocalMcpServerMeta[] {
  try {
    const arr = JSON.parse(raw);
    return Array.isArray(arr) ? (arr as LocalMcpServerMeta[]) : [];
  } catch {
    return [];
  }
}

function computeOnline(status: string, lastSeenAt: string): "online" | "offline" {
  if (status !== "online" || !lastSeenAt) return "offline";
  const ts = Date.parse(lastSeenAt);
  if (!Number.isFinite(ts)) return "offline";
  return Date.now() - ts <= ONLINE_TTL_MS ? "online" : "offline";
}

function rowToAgent(r: Record<string, unknown>): ClientMcpAgentRow {
  const statusStr = String(r.status || "offline");
  const lastSeenAt = String(r.last_seen_at || "");
  return {
    id: String(r.id || ""),
    profileId: String(r.profile_id || ""),
    label: String(r.label || "Local Hub"),
    tokenHash: String(r.token_hash || ""),
    servers: parseServers(String(r.servers_json || "[]")),
    permissions: parsePermissions(String(r.permissions_json || "{}")),
    status: computeOnline(statusStr, lastSeenAt),
    deviceInfo: String(r.device_info || ""),
    lastSeenAt,
    createdAt: String(r.created_at || ""),
  };
}

export function toPublicAgent(a: ClientMcpAgentRow): PublicClientMcpAgent {
  return {
    id: a.id,
    profileId: a.profileId,
    label: a.label,
    servers: a.servers,
    permissions: a.permissions,
    status: a.status,
    deviceInfo: a.deviceInfo,
    lastSeenAt: a.lastSeenAt,
    createdAt: a.createdAt,
  };
}

export function insertClientMcpAgent(params: {
  id: string;
  profileId: string;
  label: string;
  tokenHash: string;
}): PublicClientMcpAgent {
  const db = getDb();
  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO client_mcp_agents
      (id, profile_id, label, token_hash, servers_json, permissions_json, status, device_info, last_seen_at, created_at)
     VALUES (?, ?, ?, ?, '[]', ?, 'offline', '', '', ?)`,
  ).run(params.id, params.profileId, params.label, params.tokenHash, JSON.stringify(DEFAULT_LOCAL_MCP_PERMISSIONS), now);
  return {
    id: params.id,
    profileId: params.profileId,
    label: params.label,
    servers: [],
    permissions: { ...DEFAULT_LOCAL_MCP_PERMISSIONS },
    status: "offline",
    deviceInfo: "",
    lastSeenAt: "",
    createdAt: now,
  };
}

export function listClientMcpAgentsByProfile(profileId: string): PublicClientMcpAgent[] {
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT id, profile_id, label, token_hash, servers_json, permissions_json, status, device_info, last_seen_at, created_at
       FROM client_mcp_agents WHERE profile_id = ? ORDER BY created_at DESC`,
    )
    .all(profileId) as Array<Record<string, unknown>>;
  return rows.map(rowToAgent).map(toPublicAgent);
}

export function getClientMcpAgentByIdForProfile(
  id: string,
  profileId: string,
): ClientMcpAgentRow | null {
  const db = getDb();
  const row = db
    .prepare(
      `SELECT id, profile_id, label, token_hash, servers_json, permissions_json, status, device_info, last_seen_at, created_at
       FROM client_mcp_agents WHERE id = ? AND profile_id = ?`,
    )
    .get(id, profileId) as Record<string, unknown> | undefined;
  return row ? rowToAgent(row) : null;
}

export function getClientMcpAgentByTokenHash(tokenHash: string): ClientMcpAgentRow | null {
  const db = getDb();
  const row = db
    .prepare(
      `SELECT id, profile_id, label, token_hash, servers_json, permissions_json, status, device_info, last_seen_at, created_at
       FROM client_mcp_agents WHERE token_hash = ?`,
    )
    .get(tokenHash) as Record<string, unknown> | undefined;
  return row ? rowToAgent(row) : null;
}

export function updateClientMcpAgentMeta(
  id: string,
  profileId: string,
  patch: { label?: string; permissions?: LocalMcpPermissions },
): PublicClientMcpAgent | null {
  const current = getClientMcpAgentByIdForProfile(id, profileId);
  if (!current) return null;
  const db = getDb();
  const nextLabel = patch.label !== undefined ? patch.label : current.label;
  const nextPerms = patch.permissions ?? current.permissions;
  db.prepare(
    `UPDATE client_mcp_agents SET label = ?, permissions_json = ? WHERE id = ? AND profile_id = ?`,
  ).run(nextLabel, JSON.stringify(nextPerms), id, profileId);
  const updated = getClientMcpAgentByIdForProfile(id, profileId);
  return updated ? toPublicAgent(updated) : null;
}

export function updateClientMcpAgentHeartbeat(
  id: string,
  patch: {
    status: "online" | "offline";
    servers?: LocalMcpServerMeta[];
    deviceInfo?: string;
  },
): void {
  const db = getDb();
  const now = new Date().toISOString();
  if (patch.servers !== undefined && patch.deviceInfo !== undefined) {
    db.prepare(
      `UPDATE client_mcp_agents SET status = ?, servers_json = ?, device_info = ?, last_seen_at = ? WHERE id = ?`,
    ).run(patch.status, JSON.stringify(patch.servers), patch.deviceInfo, now, id);
  } else if (patch.servers !== undefined) {
    db.prepare(
      `UPDATE client_mcp_agents SET status = ?, servers_json = ?, last_seen_at = ? WHERE id = ?`,
    ).run(patch.status, JSON.stringify(patch.servers), now, id);
  } else {
    db.prepare(
      `UPDATE client_mcp_agents SET status = ?, last_seen_at = ? WHERE id = ?`,
    ).run(patch.status, now, id);
  }
}

export function deleteClientMcpAgentForProfile(id: string, profileId: string): boolean {
  const db = getDb();
  const info = db
    .prepare(`DELETE FROM client_mcp_agents WHERE id = ? AND profile_id = ?`)
    .run(id, profileId) as { changes: number };
  return (info.changes ?? 0) > 0;
}
