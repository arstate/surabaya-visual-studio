import "server-only";
import { parseUserRoles, primaryUserRole, serializeUserRoles } from "@/lib/roles";
import { getDb } from "./connection";
import type { PublicUserProfile, UserRole } from "@/types/studio";

export interface RawProfileRow {
  id: string;
  username: string;
  name: string;
  role: string;
  opd: string;
  bio: string;
  avatar_path: string;
  pin_hash: string;
  created_at: string;
  updated_at: string;
}

function toPublicProfile(r: RawProfileRow): PublicUserProfile {
  const roles = parseUserRoles(r.role);
  return {
    id: r.id,
    username: r.username,
    name: r.name,
    role: primaryUserRole(roles),
    roles,
    opd: r.opd,
    bio: r.bio,
    avatarPath: r.avatar_path,
    hasPin: Boolean(r.pin_hash),
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}

export function ensureSeedProfiles(): void {
  // Clean mode: do not auto-seed default accounts when profiles table is empty.
  // Users register directly via username + password.
}

export function getOrCreateAppSecret(key: string, generator: () => string): string {
  const db = getDb();
  const row = db.prepare("SELECT value FROM app_secrets WHERE key = ?").get(key) as
    | { value: string }
    | undefined;
  if (row?.value) return row.value;
  const val = generator();
  db.prepare("INSERT OR IGNORE INTO app_secrets (key, value) VALUES (?, ?)").run(key, val);
  const saved = db.prepare("SELECT value FROM app_secrets WHERE key = ?").get(key) as
    | { value: string }
    | undefined;
  return saved?.value || val;
}

export function listProfiles(): PublicUserProfile[] {
  ensureSeedProfiles();
  const db = getDb();
  const rows = db
    .prepare(
      "SELECT id, username, name, role, opd, bio, avatar_path, pin_hash, created_at, updated_at FROM profiles ORDER BY created_at ASC",
    )
    .all() as unknown as RawProfileRow[];
  return rows.map(toPublicProfile);
}

export function getRawProfileById(id: string): RawProfileRow | null {
  ensureSeedProfiles();
  const db = getDb();
  const row = db
    .prepare(
      "SELECT id, username, name, role, opd, bio, avatar_path, pin_hash, created_at, updated_at FROM profiles WHERE id = ?",
    )
    .get(id) as unknown as RawProfileRow | undefined;
  return row ? { ...row } : null;
}

export function getRawProfileByUsername(username: string): RawProfileRow | null {
  ensureSeedProfiles();
  const db = getDb();
  const row = db
    .prepare(
      "SELECT id, username, name, role, opd, bio, avatar_path, pin_hash, created_at, updated_at FROM profiles WHERE lower(username) = lower(?)",
    )
    .get(username) as unknown as RawProfileRow | undefined;
  return row ? { ...row } : null;
}

export function getPublicProfileById(id: string): PublicUserProfile | null {
  const raw = getRawProfileById(id);
  return raw ? toPublicProfile(raw) : null;
}

export function insertProfile(data: {
  id: string;
  username: string;
  name: string;
  role: UserRole | UserRole[];
  opd: string;
  bio: string;
  avatarPath?: string;
  pinHash?: string;
}): PublicUserProfile {
  const db = getDb();
  const now = new Date().toISOString();
  db.prepare(`
    INSERT INTO profiles (id, username, name, role, opd, bio, avatar_path, pin_hash, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    data.id,
    data.username,
    data.name,
    serializeUserRoles(parseUserRoles(data.role)),
    data.opd,
    data.bio,
    data.avatarPath || "",
    data.pinHash || "",
    now,
    now,
  );
  return getPublicProfileById(data.id)!;
}

export function updateProfileRow(
  id: string,
  patch: {
    name?: string;
    role?: UserRole | UserRole[];
    opd?: string;
    bio?: string;
    avatarPath?: string;
    pinHash?: string;
  },
): PublicUserProfile | null {
  const db = getDb();
  const prev = getRawProfileById(id);
  if (!prev) return null;
  const now = new Date().toISOString();
  db.prepare(`
    UPDATE profiles
    SET name = ?, role = ?, opd = ?, bio = ?, avatar_path = ?, pin_hash = ?, updated_at = ?
    WHERE id = ?
  `).run(
    patch.name ?? prev.name,
    patch.role !== undefined ? serializeUserRoles(parseUserRoles(patch.role)) : prev.role,
    patch.opd ?? prev.opd,
    patch.bio ?? prev.bio,
    patch.avatarPath !== undefined ? patch.avatarPath : prev.avatar_path,
    patch.pinHash !== undefined ? patch.pinHash : prev.pin_hash,
    now,
    id,
  );
  return getPublicProfileById(id);
}
