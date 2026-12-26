import "server-only";
import { mkdirSync } from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { parseUserRoles, primaryUserRole, serializeUserRoles } from "@/lib/roles";
import type {
  ArchivePost,
  ChatAttachment,
  ChatMessage,
  ChatSessionDetail,
  ChatSessionSummary,
  MonthSyncStatus,
  MoodboardItem,
  PublicUserProfile,
  RadarIssue,
  StoryboardScene,
  UserRole,
} from "@/types/studio";

const DB_DIR = path.join(process.cwd(), "data");
const DB_PATH = path.join(DB_DIR, "surabaya-studio.sqlite");

let dbInstance: DatabaseSync | null = null;

function getDb(): DatabaseSync {
  if (dbInstance) return dbInstance;
  mkdirSync(DB_DIR, { recursive: true });
  const db = new DatabaseSync(DB_PATH);
  db.exec("PRAGMA journal_mode = WAL;");
  db.exec("PRAGMA busy_timeout = 5000;");
  db.exec("PRAGMA foreign_keys = ON;");
  db.exec(`
    CREATE TABLE IF NOT EXISTS ig_posts (
      code TEXT PRIMARY KEY,
      date TEXT NOT NULL DEFAULT '',
      media_type TEXT NOT NULL DEFAULT 'photo',
      title TEXT NOT NULL DEFAULT '',
      caption TEXT NOT NULL DEFAULT '',
      likes INTEGER NOT NULL DEFAULT 0,
      comments INTEGER NOT NULL DEFAULT 0,
      plays INTEGER,
      thumb TEXT NOT NULL DEFAULT '',
      full_url TEXT NOT NULL DEFAULT '',
      permalink TEXT NOT NULL DEFAULT '',
      source TEXT NOT NULL DEFAULT 'live',
      updated_at TEXT NOT NULL DEFAULT ''
    );
    CREATE INDEX IF NOT EXISTS idx_ig_posts_date ON ig_posts(date DESC);
    CREATE TABLE IF NOT EXISTS ig_sync_meta (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      fetched_at TEXT NOT NULL,
      followers INTEGER NOT NULL,
      media_count INTEGER NOT NULL,
      pages_fetched INTEGER NOT NULL,
      has_more INTEGER NOT NULL DEFAULT 0
    );
    CREATE TABLE IF NOT EXISTS ig_month_sync (
      month TEXT PRIMARY KEY,
      post_count INTEGER NOT NULL DEFAULT 0,
      complete INTEGER NOT NULL DEFAULT 0,
      synced_at TEXT NOT NULL DEFAULT ''
    );
    CREATE TABLE IF NOT EXISTS radar_issues (
      id TEXT PRIMARY KEY,
      date TEXT NOT NULL DEFAULT '',
      title TEXT NOT NULL DEFAULT '',
      source TEXT NOT NULL DEFAULT '',
      category TEXT NOT NULL DEFAULT 'Agenda Kota',
      neutrality TEXT NOT NULL DEFAULT 'aman',
      summary TEXT NOT NULL DEFAULT '',
      link TEXT NOT NULL DEFAULT '',
      updated_at TEXT NOT NULL DEFAULT ''
    );
    CREATE TABLE IF NOT EXISTS radar_sync_meta (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      fetched_at TEXT NOT NULL,
      origin TEXT NOT NULL DEFAULT 'live'
    );
    CREATE TABLE IF NOT EXISTS profiles (
      id TEXT PRIMARY KEY,
      username TEXT UNIQUE NOT NULL,
      name TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'Magang / Desainer',
      opd TEXT NOT NULL DEFAULT 'Bidang IKP Diskominfo Surabaya',
      bio TEXT NOT NULL DEFAULT '',
      avatar_path TEXT NOT NULL DEFAULT '',
      pin_hash TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS app_secrets (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS ai_sessions (
      id TEXT PRIMARY KEY,
      profile_id TEXT NOT NULL,
      title TEXT NOT NULL,
      model TEXT NOT NULL DEFAULT 'auto',
      compact_summary TEXT NOT NULL DEFAULT '',
      compacted_until_idx INTEGER NOT NULL DEFAULT 0,
      token_estimate INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_ai_sessions_profile_updated ON ai_sessions(profile_id, updated_at DESC);
    CREATE TABLE IF NOT EXISTS ai_messages (
      id TEXT PRIMARY KEY,
      session_id TEXT NOT NULL,
      seq INTEGER NOT NULL,
      role TEXT NOT NULL,
      content TEXT NOT NULL,
      tool TEXT NOT NULL DEFAULT '',
      attachments_json TEXT NOT NULL DEFAULT '[]',
      actions_json TEXT NOT NULL DEFAULT '[]',
      trace_json TEXT NOT NULL DEFAULT '[]',
      model TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      FOREIGN KEY (session_id) REFERENCES ai_sessions(id) ON DELETE CASCADE
    );
    CREATE INDEX IF NOT EXISTS idx_ai_messages_session_seq ON ai_messages(session_id, seq ASC);
    CREATE TABLE IF NOT EXISTS ai_attachments (
      filename TEXT PRIMARY KEY,
      profile_id TEXT NOT NULL,
      mime TEXT NOT NULL,
      original_name TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_ai_attachments_profile ON ai_attachments(profile_id);
    CREATE TABLE IF NOT EXISTS moodboard_items (
      id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL,
      kind TEXT NOT NULL DEFAULT 'note',
      title TEXT NOT NULL DEFAULT '',
      url TEXT NOT NULL DEFAULT '',
      hex TEXT NOT NULL DEFAULT '',
      note TEXT NOT NULL DEFAULT '',
      sort_order INTEGER NOT NULL DEFAULT 0,
      created_by_id TEXT NOT NULL DEFAULT '',
      created_by TEXT NOT NULL DEFAULT '',
      created_by_avatar TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_moodboard_project ON moodboard_items(project_id, sort_order ASC, created_at ASC);
    CREATE TABLE IF NOT EXISTS storyboard_scenes (
      id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL,
      scene_order INTEGER NOT NULL DEFAULT 1,
      title TEXT NOT NULL DEFAULT '',
      duration_sec REAL NOT NULL DEFAULT 3,
      visual TEXT NOT NULL DEFAULT '',
      on_screen_text TEXT NOT NULL DEFAULT '',
      voiceover TEXT NOT NULL DEFAULT '',
      frame_url TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'draft',
      created_by_id TEXT NOT NULL DEFAULT '',
      created_by TEXT NOT NULL DEFAULT '',
      created_by_avatar TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_storyboard_project ON storyboard_scenes(project_id, scene_order ASC, created_at ASC);
  `);
  // Migration for existing DBs created before attachments_json existed
  const msgCols = db.prepare("PRAGMA table_info(ai_messages)").all() as Array<{ name: string }>;
  if (!msgCols.some((c) => c.name === "attachments_json")) {
    db.exec("ALTER TABLE ai_messages ADD COLUMN attachments_json TEXT NOT NULL DEFAULT '[]';");
  }
  const sbCols = db.prepare("PRAGMA table_info(storyboard_scenes)").all() as Array<{ name: string }>;
  if (!sbCols.some((c) => c.name === "kind")) {
    db.exec("ALTER TABLE storyboard_scenes ADD COLUMN kind TEXT NOT NULL DEFAULT 'scene';");
  }
  dbInstance = db;
  return db;
}

export interface SqliteFeedMeta {
  fetchedAt: string;
  followers: number;
  mediaCount: number;
  pagesFetched: number;
  hasMore: boolean;
}

export function saveFeedToSqlite(posts: ArchivePost[], meta: SqliteFeedMeta): void {
  const db = getDb();
  const now = new Date().toISOString();
  const upsert = db.prepare(`
    INSERT INTO ig_posts (
      code, date, media_type, title, caption, likes, comments, plays,
      thumb, full_url, permalink, source, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(code) DO UPDATE SET
      date = excluded.date,
      media_type = excluded.media_type,
      title = excluded.title,
      caption = excluded.caption,
      likes = excluded.likes,
      comments = excluded.comments,
      plays = COALESCE(excluded.plays, ig_posts.plays),
      thumb = CASE WHEN excluded.thumb != '' THEN excluded.thumb ELSE ig_posts.thumb END,
      full_url = CASE WHEN excluded.full_url != '' THEN excluded.full_url ELSE ig_posts.full_url END,
      permalink = excluded.permalink,
      source = CASE WHEN excluded.source = 'live' THEN 'live' ELSE ig_posts.source END,
      updated_at = excluded.updated_at
  `);

  db.exec("BEGIN");
  try {
    for (const p of posts) {
      if (!p.code) continue;
      upsert.run(
        p.code,
        p.date || "",
        p.mediaType || "photo",
        p.title || "",
        p.caption || "",
        Number(p.likes || 0),
        Number(p.comments || 0),
        p.plays === null || p.plays === undefined ? null : Number(p.plays),
        p.thumb || "",
        p.full || "",
        p.permalink || "",
        p.source === "live" ? "live" : "archive",
        now,
      );
    }
    db.prepare(`
      INSERT INTO ig_sync_meta (id, fetched_at, followers, media_count, pages_fetched, has_more)
      VALUES (1, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        fetched_at = excluded.fetched_at,
        followers = excluded.followers,
        media_count = excluded.media_count,
        pages_fetched = excluded.pages_fetched,
        has_more = excluded.has_more
    `).run(meta.fetchedAt, meta.followers, meta.mediaCount, meta.pagesFetched, meta.hasMore ? 1 : 0);
    db.exec("COMMIT");
  } catch (err) {
    db.exec("ROLLBACK");
    throw err;
  }
}

export function readFeedFromSqlite(month?: string): {
  meta: SqliteFeedMeta | null;
  posts: ArchivePost[];
} {
  const db = getDb();
  const metaRow = db
    .prepare("SELECT fetched_at, followers, media_count, pages_fetched, has_more FROM ig_sync_meta WHERE id = 1")
    .get() as
    | {
        fetched_at: string;
        followers: number;
        media_count: number;
        pages_fetched: number;
        has_more: number;
      }
    | undefined;

  const sql =
    month && /^\d{4}-\d{2}$/.test(month)
      ? "SELECT code, date, media_type, title, caption, likes, comments, plays, thumb, full_url, permalink, source FROM ig_posts WHERE date LIKE ? ORDER BY date DESC, (likes + comments) DESC"
      : "SELECT code, date, media_type, title, caption, likes, comments, plays, thumb, full_url, permalink, source FROM ig_posts ORDER BY date DESC, (likes + comments) DESC";

  const rows = (
    month && /^\d{4}-\d{2}$/.test(month)
      ? db.prepare(sql).all(`${month}%`)
      : db.prepare(sql).all()
  ) as Array<{
    code: string;
    date: string;
    media_type: string;
    title: string;
    caption: string;
    likes: number;
    comments: number;
    plays: number | null;
    thumb: string;
    full_url: string;
    permalink: string;
    source: string;
  }>;

  const posts: ArchivePost[] = rows.map((r) => ({
    code: r.code,
    date: r.date,
    mediaType: r.media_type,
    title: r.title,
    caption: r.caption,
    likes: Number(r.likes || 0),
    comments: Number(r.comments || 0),
    plays: r.plays === null || r.plays === undefined ? null : Number(r.plays),
    thumb: r.thumb,
    full: r.full_url,
    permalink: r.permalink,
    source: r.source === "live" ? "live" : "archive",
  }));

  return {
    meta: metaRow
      ? {
          fetchedAt: metaRow.fetched_at,
          followers: Number(metaRow.followers),
          mediaCount: Number(metaRow.media_count),
          pagesFetched: Number(metaRow.pages_fetched),
          hasMore: metaRow.has_more === 1,
        }
      : null,
    posts,
  };
}

export function upsertMonthPostsToSqlite(
  month: string,
  posts: ArchivePost[],
  complete: boolean,
  meta?: Partial<Pick<SqliteFeedMeta, "followers" | "mediaCount">>,
): { monthTotal: number; syncedAt: string } {
  const db = getDb();
  const now = new Date().toISOString();
  const upsert = db.prepare(`
    INSERT INTO ig_posts (
      code, date, media_type, title, caption, likes, comments, plays,
      thumb, full_url, permalink, source, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(code) DO UPDATE SET
      date = excluded.date,
      media_type = excluded.media_type,
      title = excluded.title,
      caption = excluded.caption,
      likes = excluded.likes,
      comments = excluded.comments,
      plays = COALESCE(excluded.plays, ig_posts.plays),
      thumb = CASE WHEN excluded.thumb != '' THEN excluded.thumb ELSE ig_posts.thumb END,
      full_url = CASE WHEN excluded.full_url != '' THEN excluded.full_url ELSE ig_posts.full_url END,
      permalink = excluded.permalink,
      source = CASE WHEN excluded.source = 'live' THEN 'live' ELSE ig_posts.source END,
      updated_at = excluded.updated_at
  `);

  db.exec("BEGIN");
  try {
    for (const p of posts) {
      if (!p.code) continue;
      upsert.run(
        p.code,
        p.date || "",
        p.mediaType || "photo",
        p.title || "",
        p.caption || "",
        Number(p.likes || 0),
        Number(p.comments || 0),
        p.plays === null || p.plays === undefined ? null : Number(p.plays),
        p.thumb || "",
        p.full || "",
        p.permalink || "",
        "live",
        now,
      );
    }
    const countRow = db
      .prepare("SELECT COUNT(*) AS cnt FROM ig_posts WHERE date LIKE ?")
      .get(`${month}%`) as { cnt: number };
    const monthTotal = Number(countRow?.cnt ?? 0);

    db.prepare(`
      INSERT INTO ig_month_sync (month, post_count, complete, synced_at)
      VALUES (?, ?, ?, ?)
      ON CONFLICT(month) DO UPDATE SET
        post_count = excluded.post_count,
        complete = CASE WHEN excluded.complete = 1 THEN 1 ELSE ig_month_sync.complete END,
        synced_at = excluded.synced_at
    `).run(month, monthTotal, complete ? 1 : 0, now);

    if (meta?.followers || meta?.mediaCount) {
      const prev = db
        .prepare("SELECT followers, media_count, pages_fetched, has_more FROM ig_sync_meta WHERE id = 1")
        .get() as
        | { followers: number; media_count: number; pages_fetched: number; has_more: number }
        | undefined;
      db.prepare(`
        INSERT INTO ig_sync_meta (id, fetched_at, followers, media_count, pages_fetched, has_more)
        VALUES (1, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          fetched_at = excluded.fetched_at,
          followers = excluded.followers,
          media_count = excluded.media_count
      `).run(
        now,
        meta.followers ?? prev?.followers ?? 0,
        meta.mediaCount ?? prev?.media_count ?? 0,
        prev?.pages_fetched ?? 0,
        prev?.has_more ?? 0,
      );
    }
    db.exec("COMMIT");
    return { monthTotal, syncedAt: now };
  } catch (err) {
    db.exec("ROLLBACK");
    throw err;
  }
}

export function getMonthSyncStatuses(): MonthSyncStatus[] {
  const db = getDb();
  const counts = db
    .prepare(
      "SELECT substr(date, 1, 7) AS month, COUNT(*) AS cnt FROM ig_posts WHERE date LIKE '____-__%' GROUP BY month",
    )
    .all() as Array<{ month: string; cnt: number }>;
  const syncRows = db
    .prepare("SELECT month, post_count, complete, synced_at FROM ig_month_sync")
    .all() as Array<{ month: string; post_count: number; complete: number; synced_at: string }>;

  const map = new Map<string, MonthSyncStatus>();
  for (const r of syncRows) {
    map.set(r.month, {
      month: r.month,
      postCount: Number(r.post_count || 0),
      complete: r.complete === 1,
      syncedAt: r.synced_at || "",
    });
  }
  for (const c of counts) {
    const prev = map.get(c.month);
    if (prev) {
      prev.postCount = Number(c.cnt || 0);
    } else {
      map.set(c.month, {
        month: c.month,
        postCount: Number(c.cnt || 0),
        complete: false,
        syncedAt: "",
      });
    }
  }
  return Array.from(map.values()).sort((a, b) => b.month.localeCompare(a.month));
}

export function saveRadarToSqlite(issues: RadarIssue[], fetchedAt: string): void {
  const db = getDb();
  const now = new Date().toISOString();
  db.exec("BEGIN");
  try {
    db.exec("DELETE FROM radar_issues");
    const ins = db.prepare(`
      INSERT INTO radar_issues (id, date, title, source, category, neutrality, summary, link, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    for (const item of issues) {
      ins.run(
        item.id,
        item.date,
        item.title,
        item.source,
        item.category,
        item.neutrality,
        item.summary,
        item.link,
        now,
      );
    }
    db.prepare(`
      INSERT INTO radar_sync_meta (id, fetched_at, origin)
      VALUES (1, ?, 'live')
      ON CONFLICT(id) DO UPDATE SET fetched_at = excluded.fetched_at, origin = excluded.origin
    `).run(fetchedAt);
    db.exec("COMMIT");
  } catch (err) {
    db.exec("ROLLBACK");
    throw err;
  }
}

export function readRadarFromSqlite(): {
  fetchedAt: string | null;
  issues: RadarIssue[];
} {
  const db = getDb();
  const metaRow = db.prepare("SELECT fetched_at FROM radar_sync_meta WHERE id = 1").get() as
    | { fetched_at: string }
    | undefined;
  const rows = db
    .prepare(
      "SELECT id, date, title, source, category, neutrality, summary, link FROM radar_issues ORDER BY date DESC",
    )
    .all() as Array<{
    id: string;
    date: string;
    title: string;
    source: string;
    category: RadarIssue["category"];
    neutrality: RadarIssue["neutrality"];
    summary: string;
    link: string;
  }>;
  return {
    fetchedAt: metaRow?.fetched_at ?? null,
    // node:sqlite returns null-prototype row objects; clone to plain objects for RSC serialization.
    issues: rows.map((r) => ({
      id: r.id,
      date: r.date,
      title: r.title,
      source: r.source,
      category: r.category,
      neutrality: r.neutrality,
      summary: r.summary,
      link: r.link,
    })),
  };
}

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

export function registerAiAttachmentOwner(meta: {
  filename: string;
  profileId: string;
  mime: string;
  originalName: string;
}): void {
  const db = getDb();
  db.prepare(`
    INSERT INTO ai_attachments (filename, profile_id, mime, original_name, created_at)
    VALUES (?, ?, ?, ?, ?)
    ON CONFLICT(filename) DO UPDATE SET
      profile_id = excluded.profile_id,
      mime = excluded.mime,
      original_name = excluded.original_name
  `).run(meta.filename, meta.profileId, meta.mime, meta.originalName, new Date().toISOString());
}

export function getAiAttachmentOwner(
  filename: string,
): { filename: string; profileId: string; mime: string; originalName: string } | null {
  const db = getDb();
  const row = db
    .prepare("SELECT filename, profile_id, mime, original_name FROM ai_attachments WHERE filename = ?")
    .get(filename) as
    | { filename: string; profile_id: string; mime: string; original_name: string }
    | undefined;
  if (!row) return null;
  return {
    filename: row.filename,
    profileId: row.profile_id,
    mime: row.mime,
    originalName: row.original_name,
  };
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
    pinHash?: string; // "" clears PIN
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

// ---------- AI Chat Sessions & Messages (SQLite) ----------

export const AI_CONTEXT_WINDOW_TOKENS = 256_000;
export const AI_COMPACT_TRIGGER_TOKENS = 180_000; // ~70% of 256k

export function estimateTokens(text: string): number {
  if (!text) return 0;
  // Rough cross-language approximation (ID/EN): ~3.6 chars per token
  return Math.ceil(text.length / 3.6);
}

interface RawAiSessionRow {
  id: string;
  profile_id: string;
  title: string;
  model: string;
  compact_summary: string;
  compacted_until_idx: number;
  token_estimate: number;
  created_at: string;
  updated_at: string;
  msg_count?: number;
}

interface RawAiMessageRow {
  id: string;
  session_id: string;
  seq: number;
  role: "user" | "assistant";
  content: string;
  tool: string;
  attachments_json?: string;
  actions_json: string;
  trace_json: string;
  model: string;
  created_at: string;
}

function safeJsonParse<T>(raw: string, fallback: T): T {
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function toSessionSummary(r: RawAiSessionRow): ChatSessionSummary {
  return {
    id: r.id,
    profileId: r.profile_id,
    title: r.title,
    model: r.model || "auto",
    compactSummary: r.compact_summary || "",
    tokenEstimate: Number(r.token_estimate || 0),
    messageCount: Number(r.msg_count ?? 0),
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}

function toChatMessage(r: RawAiMessageRow): ChatMessage {
  const parsedAttachments = safeJsonParse<ChatAttachment[] | undefined>(
    r.attachments_json || "[]",
    undefined,
  );
  return {
    id: r.id,
    role: r.role === "user" ? "user" : "assistant",
    content: r.content,
    tool: r.tool || undefined,
    attachments:
      Array.isArray(parsedAttachments) && parsedAttachments.length > 0
        ? parsedAttachments
        : undefined,
    actions: safeJsonParse<ChatMessage["actions"]>(r.actions_json, undefined),
    trace: safeJsonParse<ChatMessage["trace"]>(r.trace_json, undefined),
    model: r.model || undefined,
    createdAt: r.created_at,
  };
}

export function listAiSessions(profileId: string): ChatSessionSummary[] {
  const db = getDb();
  const rows = db
    .prepare(`
      SELECT s.id, s.profile_id, s.title, s.model, s.compact_summary, s.compacted_until_idx,
             s.token_estimate, s.created_at, s.updated_at,
             (SELECT COUNT(*) FROM ai_messages m WHERE m.session_id = s.id) AS msg_count
      FROM ai_sessions s
      WHERE s.profile_id = ?
      ORDER BY s.updated_at DESC
      LIMIT 60
    `)
    .all(profileId) as unknown as RawAiSessionRow[];
  return rows.map(toSessionSummary);
}

export function getAiSessionRaw(
  sessionId: string,
  profileId: string,
): { row: RawAiSessionRow; messages: Array<RawAiMessageRow> } | null {
  const db = getDb();
  const row = db
    .prepare(`
      SELECT s.id, s.profile_id, s.title, s.model, s.compact_summary, s.compacted_until_idx,
             s.token_estimate, s.created_at, s.updated_at,
             (SELECT COUNT(*) FROM ai_messages m WHERE m.session_id = s.id) AS msg_count
      FROM ai_sessions s
      WHERE s.id = ? AND s.profile_id = ?
    `)
    .get(sessionId, profileId) as unknown as RawAiSessionRow | undefined;
  if (!row) return null;
  const messages = db
    .prepare(
      "SELECT id, session_id, seq, role, content, tool, attachments_json, actions_json, trace_json, model, created_at FROM ai_messages WHERE session_id = ? ORDER BY seq ASC",
    )
    .all(sessionId) as unknown as RawAiMessageRow[];
  return { row: { ...row }, messages: messages.map((m) => ({ ...m })) };
}

export function getAiSessionDetail(
  sessionId: string,
  profileId: string,
): ChatSessionDetail | null {
  const data = getAiSessionRaw(sessionId, profileId);
  if (!data) return null;
  return {
    ...toSessionSummary(data.row),
    messages: data.messages.map(toChatMessage),
  };
}

export function createAiSession(
  profileId: string,
  title = "Sesi Baru",
  model = "auto",
): ChatSessionSummary {
  const db = getDb();
  const now = new Date().toISOString();
  const id = `ses_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
  db.prepare(`
    INSERT INTO ai_sessions (id, profile_id, title, model, compact_summary, compacted_until_idx, token_estimate, created_at, updated_at)
    VALUES (?, ?, ?, ?, '', 0, 0, ?, ?)
  `).run(id, profileId, title.slice(0, 80) || "Sesi Baru", model, now, now);
  return {
    id,
    profileId,
    title: title.slice(0, 80) || "Sesi Baru",
    model,
    compactSummary: "",
    tokenEstimate: 0,
    messageCount: 0,
    createdAt: now,
    updatedAt: now,
  };
}

export function renameAiSession(sessionId: string, profileId: string, title: string): boolean {
  const db = getDb();
  const now = new Date().toISOString();
  const res = db
    .prepare("UPDATE ai_sessions SET title = ?, updated_at = ? WHERE id = ? AND profile_id = ?")
    .run(title.trim().slice(0, 80) || "Sesi Baru", now, sessionId, profileId);
  return Number(res.changes) > 0;
}

export function deleteAiSession(sessionId: string, profileId: string): boolean {
  const db = getDb();
  const owner = db
    .prepare("SELECT id FROM ai_sessions WHERE id = ? AND profile_id = ?")
    .get(sessionId, profileId) as { id: string } | undefined;
  if (!owner) return false;
  db.exec("BEGIN");
  try {
    db.prepare("DELETE FROM ai_messages WHERE session_id = ?").run(sessionId);
    db.prepare("DELETE FROM ai_sessions WHERE id = ? AND profile_id = ?").run(sessionId, profileId);
    db.exec("COMMIT");
    return true;
  } catch (err) {
    db.exec("ROLLBACK");
    throw err;
  }
}

export function appendAiMessage(
  sessionId: string,
  profileId: string,
  msg: Omit<ChatMessage, "id" | "createdAt"> & { id?: string; createdAt?: string },
): { message: ChatMessage; seq: number } | null {
  const db = getDb();
  const owner = db
    .prepare("SELECT id, title, msg_count FROM (SELECT s.id, s.title, (SELECT COUNT(*) FROM ai_messages m WHERE m.session_id = s.id) AS msg_count FROM ai_sessions s WHERE s.id = ? AND s.profile_id = ?)")
    .get(sessionId, profileId) as { id: string; title: string; msg_count: number } | undefined;
  if (!owner) return null;

  const maxRow = db
    .prepare("SELECT COALESCE(MAX(seq), 0) AS max_seq FROM ai_messages WHERE session_id = ?")
    .get(sessionId) as { max_seq: number };
  const seq = Number(maxRow?.max_seq ?? 0) + 1;
  const id = msg.id || `m_${Date.now().toString(36)}_${seq}`;
  const createdAt = msg.createdAt || new Date().toISOString();

  db.prepare(`
    INSERT INTO ai_messages (id, session_id, seq, role, content, tool, attachments_json, actions_json, trace_json, model, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    id,
    sessionId,
    seq,
    msg.role,
    msg.content,
    msg.tool || "",
    JSON.stringify(msg.attachments ?? []),
    JSON.stringify(msg.actions ?? []),
    JSON.stringify(msg.trace ?? []),
    msg.model || "",
    createdAt,
  );

  // Auto-title session from the first user prompt
  const shouldRetitle = msg.role === "user" && Number(owner.msg_count) === 0 && (!owner.title || owner.title === "Sesi Baru");
  if (shouldRetitle) {
    const autoTitle = msg.content.replace(/\s+/g, " ").trim().slice(0, 56);
    db.prepare("UPDATE ai_sessions SET title = ?, model = COALESCE(NULLIF(?, ''), model), updated_at = ? WHERE id = ?")
      .run(autoTitle || "Sesi Baru", msg.model || "", createdAt, sessionId);
  } else {
    db.prepare("UPDATE ai_sessions SET model = COALESCE(NULLIF(?, ''), model), updated_at = ? WHERE id = ?")
      .run(msg.model || "", createdAt, sessionId);
  }

  return {
    seq,
    message: {
      id,
      role: msg.role,
      content: msg.content,
      tool: msg.tool,
      attachments: msg.attachments && msg.attachments.length > 0 ? msg.attachments : undefined,
      actions: msg.actions,
      trace: msg.trace,
      model: msg.model,
      createdAt,
    },
  };
}

export function updateAiSessionContext(
  sessionId: string,
  profileId: string,
  patch: {
    compactSummary?: string;
    compactedUntilIdx?: number;
    tokenEstimate: number;
    model?: string;
  },
): void {
  const db = getDb();
  const prev = db
    .prepare("SELECT compact_summary, compacted_until_idx, model FROM ai_sessions WHERE id = ? AND profile_id = ?")
    .get(sessionId, profileId) as
    | { compact_summary: string; compacted_until_idx: number; model: string }
    | undefined;
  if (!prev) return;
  const nextCutoff =
    patch.compactedUntilIdx !== undefined ? patch.compactedUntilIdx : prev.compacted_until_idx;
  db.prepare(
    "UPDATE ai_sessions SET compact_summary = ?, compacted_until_idx = ?, token_estimate = ?, model = ?, updated_at = ? WHERE id = ? AND profile_id = ? AND compacted_until_idx <= ?",
  ).run(
    patch.compactSummary !== undefined ? patch.compactSummary : prev.compact_summary,
    nextCutoff,
    patch.tokenEstimate,
    patch.model ?? prev.model,
    new Date().toISOString(),
    sessionId,
    profileId,
    nextCutoff,
  );
}

// ---------- Moodboard & Storyboard (SQLite) ----------

interface RawMoodboardRow {
  id: string;
  project_id: string;
  kind: MoodboardItem["kind"];
  title: string;
  url: string;
  hex: string;
  note: string;
  sort_order: number;
  created_by_id: string;
  created_by: string;
  created_by_avatar: string;
  created_at: string;
}

interface RawStoryboardRow {
  id: string;
  project_id: string;
  scene_order: number;
  title: string;
  duration_sec: number;
  visual: string;
  on_screen_text: string;
  voiceover: string;
  frame_url: string;
  kind?: string;
  status: StoryboardScene["status"];
  created_by_id: string;
  created_by: string;
  created_by_avatar: string;
  created_at: string;
}

function mapMoodboardRow(r: RawMoodboardRow): MoodboardItem {
  return {
    id: r.id,
    kind: r.kind,
    title: r.title,
    url: r.url || undefined,
    hex: r.hex || undefined,
    note: r.note || undefined,
    createdById: r.created_by_id || undefined,
    createdBy: r.created_by,
    createdByAvatar: r.created_by_avatar || undefined,
    createdAt: r.created_at,
  };
}

function mapStoryboardRow(r: RawStoryboardRow): StoryboardScene {
  return {
    id: r.id,
    order: r.scene_order,
    title: r.title,
    durationSec: Number(r.duration_sec || 0),
    visual: r.visual,
    onScreenText: r.on_screen_text || undefined,
    voiceover: r.voiceover || undefined,
    frameUrl: r.frame_url || undefined,
    kind: r.kind === "pdf" ? "pdf" : "scene",
    status: r.status,
    createdById: r.created_by_id || undefined,
    createdBy: r.created_by,
    createdByAvatar: r.created_by_avatar || undefined,
    createdAt: r.created_at,
  };
}

export function listMoodboardItems(projectId: string): MoodboardItem[] {
  const db = getDb();
  const rows = db
    .prepare(
      "SELECT * FROM moodboard_items WHERE project_id = ? ORDER BY sort_order ASC, created_at ASC",
    )
    .all(projectId) as unknown as RawMoodboardRow[];
  return rows.map(mapMoodboardRow);
}

export function getMoodboardItemById(projectId: string, itemId: string): MoodboardItem | null {
  const db = getDb();
  const row = db
    .prepare("SELECT * FROM moodboard_items WHERE project_id = ? AND id = ?")
    .get(projectId, itemId) as unknown as RawMoodboardRow | undefined;
  return row ? mapMoodboardRow(row) : null;
}

export function insertMoodboardItem(
  projectId: string,
  item: Omit<MoodboardItem, "id" | "createdAt"> & { id?: string },
): MoodboardItem {
  const db = getDb();
  const id = item.id || `mb_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
  const now = new Date().toISOString();
  db.exec("BEGIN IMMEDIATE");
  try {
    const maxRow = db
      .prepare("SELECT COALESCE(MAX(sort_order), 0) AS max_order FROM moodboard_items WHERE project_id = ?")
      .get(projectId) as { max_order: number };
    db.prepare(`
      INSERT INTO moodboard_items (
        id, project_id, kind, title, url, hex, note, sort_order,
        created_by_id, created_by, created_by_avatar, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      id,
      projectId,
      item.kind,
      item.title,
      item.url || "",
      item.hex || "",
      item.note || "",
      Number(maxRow?.max_order ?? 0) + 1,
      item.createdById || "",
      item.createdBy,
      item.createdByAvatar || "",
      now,
      now,
    );
    db.exec("COMMIT");
  } catch (err) {
    db.exec("ROLLBACK");
    throw err;
  }
  return getMoodboardItemById(projectId, id)!;
}

export function updateMoodboardItem(
  projectId: string,
  itemId: string,
  patch: { title?: string; url?: string; hex?: string; note?: string },
): MoodboardItem | null {
  const db = getDb();
  const prev = db
    .prepare("SELECT * FROM moodboard_items WHERE project_id = ? AND id = ?")
    .get(projectId, itemId) as unknown as RawMoodboardRow | undefined;
  if (!prev) return null;
  const now = new Date().toISOString();
  db.prepare(`
    UPDATE moodboard_items
    SET title = ?, url = ?, hex = ?, note = ?, updated_at = ?
    WHERE project_id = ? AND id = ?
  `).run(
    patch.title !== undefined ? patch.title : prev.title,
    patch.url !== undefined ? patch.url : prev.url,
    patch.hex !== undefined ? patch.hex : prev.hex,
    patch.note !== undefined ? patch.note : prev.note,
    now,
    projectId,
    itemId,
  );
  return getMoodboardItemById(projectId, itemId);
}

export function deleteMoodboardItem(projectId: string, itemId: string): MoodboardItem | null {
  const db = getDb();
  const existing = getMoodboardItemById(projectId, itemId);
  if (!existing) return null;
  db.prepare("DELETE FROM moodboard_items WHERE project_id = ? AND id = ?").run(projectId, itemId);
  return existing;
}

export function listStoryboardScenes(projectId: string): StoryboardScene[] {
  const db = getDb();
  const rows = db
    .prepare(
      "SELECT * FROM storyboard_scenes WHERE project_id = ? ORDER BY scene_order ASC, created_at ASC",
    )
    .all(projectId) as unknown as RawStoryboardRow[];
  return rows.map(mapStoryboardRow);
}

export function getStoryboardSceneById(projectId: string, sceneId: string): StoryboardScene | null {
  const db = getDb();
  const row = db
    .prepare("SELECT * FROM storyboard_scenes WHERE project_id = ? AND id = ?")
    .get(projectId, sceneId) as unknown as RawStoryboardRow | undefined;
  return row ? mapStoryboardRow(row) : null;
}

export function insertStoryboardScene(
  projectId: string,
  scene: Omit<StoryboardScene, "id" | "order" | "createdAt"> & { id?: string; order?: number },
): StoryboardScene {
  const db = getDb();
  const id = scene.id || `sb_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
  const now = new Date().toISOString();
  db.exec("BEGIN IMMEDIATE");
  try {
    const maxRow = db
      .prepare("SELECT COALESCE(MAX(scene_order), 0) AS max_order FROM storyboard_scenes WHERE project_id = ?")
      .get(projectId) as { max_order: number };
    const order = scene.order ?? Number(maxRow?.max_order ?? 0) + 1;
    db.prepare(`
      INSERT INTO storyboard_scenes (
        id, project_id, scene_order, title, duration_sec, visual,
        on_screen_text, voiceover, frame_url, kind, status,
        created_by_id, created_by, created_by_avatar, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      id,
      projectId,
      order,
      scene.title,
      Math.max(0.5, Math.min(300, Number(scene.durationSec || 3))),
      scene.visual,
      scene.onScreenText || "",
      scene.voiceover || "",
      scene.frameUrl || "",
      scene.kind === "pdf" ? "pdf" : "scene",
      scene.status || "draft",
      scene.createdById || "",
      scene.createdBy,
      scene.createdByAvatar || "",
      now,
      now,
    );
    db.exec("COMMIT");
  } catch (err) {
    db.exec("ROLLBACK");
    throw err;
  }
  return getStoryboardSceneById(projectId, id)!;
}

export function updateStoryboardScene(
  projectId: string,
  sceneId: string,
  patch: {
    title?: string;
    durationSec?: number;
    visual?: string;
    onScreenText?: string;
    voiceover?: string;
    frameUrl?: string;
    status?: StoryboardScene["status"];
  },
): StoryboardScene | null {
  const db = getDb();
  const prev = db
    .prepare("SELECT * FROM storyboard_scenes WHERE project_id = ? AND id = ?")
    .get(projectId, sceneId) as unknown as RawStoryboardRow | undefined;
  if (!prev) return null;
  const now = new Date().toISOString();
  db.prepare(`
    UPDATE storyboard_scenes
    SET title = ?, duration_sec = ?, visual = ?, on_screen_text = ?, voiceover = ?, frame_url = ?, status = ?, updated_at = ?
    WHERE project_id = ? AND id = ?
  `).run(
    patch.title !== undefined ? patch.title : prev.title,
    patch.durationSec !== undefined ? Math.max(0.5, Math.min(300, patch.durationSec)) : prev.duration_sec,
    patch.visual !== undefined ? patch.visual : prev.visual,
    patch.onScreenText !== undefined ? patch.onScreenText : prev.on_screen_text,
    patch.voiceover !== undefined ? patch.voiceover : prev.voiceover,
    patch.frameUrl !== undefined ? patch.frameUrl : prev.frame_url,
    patch.status !== undefined ? patch.status : prev.status,
    now,
    projectId,
    sceneId,
  );
  return getStoryboardSceneById(projectId, sceneId);
}

export function moveStoryboardScene(
  projectId: string,
  sceneId: string,
  direction: "up" | "down",
): StoryboardScene[] {
  const db = getDb();
  db.exec("BEGIN IMMEDIATE");
  try {
    const rows = db
      .prepare("SELECT id FROM storyboard_scenes WHERE project_id = ? ORDER BY scene_order ASC, created_at ASC")
      .all(projectId) as Array<{ id: string }>;
    const idx = rows.findIndex((r) => r.id === sceneId);
    if (idx === -1) {
      db.exec("COMMIT");
      return listStoryboardScenes(projectId);
    }
    const swapIdx = direction === "up" ? idx - 1 : idx + 1;
    if (swapIdx < 0 || swapIdx >= rows.length) {
      db.exec("COMMIT");
      return listStoryboardScenes(projectId);
    }
    const nextIds = rows.map((r) => r.id);
    [nextIds[idx], nextIds[swapIdx]] = [nextIds[swapIdx], nextIds[idx]];
    const upd = db.prepare("UPDATE storyboard_scenes SET scene_order = ? WHERE project_id = ? AND id = ?");
    nextIds.forEach((id, i) => upd.run(i + 1, projectId, id));
    db.exec("COMMIT");
  } catch (err) {
    db.exec("ROLLBACK");
    throw err;
  }
  return listStoryboardScenes(projectId);
}

export function deleteStoryboardScene(projectId: string, sceneId: string): StoryboardScene | null {
  const db = getDb();
  const existing = getStoryboardSceneById(projectId, sceneId);
  if (!existing) return null;
  db.prepare("DELETE FROM storyboard_scenes WHERE project_id = ? AND id = ?").run(projectId, sceneId);
  return existing;
}

export function deleteProjectBoard(projectId: string): void {
  const db = getDb();
  db.exec("BEGIN");
  try {
    db.prepare("DELETE FROM moodboard_items WHERE project_id = ?").run(projectId);
    db.prepare("DELETE FROM storyboard_scenes WHERE project_id = ?").run(projectId);
    db.exec("COMMIT");
  } catch (err) {
    db.exec("ROLLBACK");
    throw err;
  }
}
