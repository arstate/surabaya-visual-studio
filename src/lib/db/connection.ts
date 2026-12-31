import "server-only";
import { mkdirSync } from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";

const DB_DIR = path.join(process.cwd(), "data");
const DB_PATH = path.join(DB_DIR, "surabaya-studio.sqlite");

let dbInstance: DatabaseSync | null = null;

export function getDb(): DatabaseSync {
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
      referenced_posts_json TEXT NOT NULL DEFAULT '[]',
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
    CREATE TABLE IF NOT EXISTS saved_collections (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      created_by_id TEXT NOT NULL DEFAULT '',
      created_by TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS saved_references (
      id TEXT PRIMARY KEY,
      collection_id TEXT NOT NULL,
      kind TEXT NOT NULL DEFAULT 'ig_post',
      title TEXT NOT NULL,
      caption TEXT NOT NULL DEFAULT '',
      source_account TEXT NOT NULL DEFAULT '',
      media_type TEXT NOT NULL DEFAULT 'photo',
      aspect_ratio TEXT NOT NULL DEFAULT '4:5',
      thumb_url TEXT NOT NULL DEFAULT '',
      media_url TEXT NOT NULL DEFAULT '',
      slides_json TEXT NOT NULL DEFAULT '[]',
      permalink TEXT NOT NULL DEFAULT '',
      likes INTEGER NOT NULL DEFAULT 0,
      comments INTEGER NOT NULL DEFAULT 0,
      idea_json TEXT NOT NULL DEFAULT '',
      saved_by_id TEXT NOT NULL DEFAULT '',
      saved_by TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      FOREIGN KEY(collection_id) REFERENCES saved_collections(id) ON DELETE CASCADE
    );
    CREATE INDEX IF NOT EXISTS idx_saved_refs_collection ON saved_references(collection_id, created_at DESC);
    CREATE TABLE IF NOT EXISTS ig_ref_custom_accounts (
      username TEXT PRIMARY KEY,
      label TEXT NOT NULL DEFAULT '',
      category TEXT NOT NULL DEFAULT 'Favorit Tim',
      added_by TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS client_mcp_agents (
      id TEXT PRIMARY KEY,
      profile_id TEXT NOT NULL,
      label TEXT NOT NULL,
      token_hash TEXT UNIQUE NOT NULL,
      servers_json TEXT NOT NULL DEFAULT '[]',
      permissions_json TEXT NOT NULL DEFAULT '{"read":true,"write":false,"edit":false,"shell":false}',
      status TEXT NOT NULL DEFAULT 'offline',
      device_info TEXT NOT NULL DEFAULT '',
      last_seen_at TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_client_mcp_agents_profile ON client_mcp_agents(profile_id, created_at DESC);
  `);
  // Migration for existing DBs created before attachments_json / referenced_posts_json existed
  const msgCols = db.prepare("PRAGMA table_info(ai_messages)").all() as Array<{ name: string }>;
  if (!msgCols.some((c) => c.name === "attachments_json")) {
    db.exec("ALTER TABLE ai_messages ADD COLUMN attachments_json TEXT NOT NULL DEFAULT '[]';");
  }
  if (!msgCols.some((c) => c.name === "referenced_posts_json")) {
    db.exec("ALTER TABLE ai_messages ADD COLUMN referenced_posts_json TEXT NOT NULL DEFAULT '[]';");
  }
  db.exec("CREATE UNIQUE INDEX IF NOT EXISTS idx_ai_messages_session_seq_uniq ON ai_messages(session_id, seq);");
  const sbCols = db.prepare("PRAGMA table_info(storyboard_scenes)").all() as Array<{ name: string }>;
  if (!sbCols.some((c) => c.name === "kind")) {
    db.exec("ALTER TABLE storyboard_scenes ADD COLUMN kind TEXT NOT NULL DEFAULT 'scene';");
  }
  if (!sbCols.some((c) => c.name === "scene_number")) {
    db.exec("ALTER TABLE storyboard_scenes ADD COLUMN scene_number INTEGER;");
  }
  if (!sbCols.some((c) => c.name === "shot_number")) {
    db.exec("ALTER TABLE storyboard_scenes ADD COLUMN shot_number INTEGER;");
  }
  if (!sbCols.some((c) => c.name === "shot_meta_json")) {
    db.exec("ALTER TABLE storyboard_scenes ADD COLUMN shot_meta_json TEXT NOT NULL DEFAULT '{}';");
  }
  const sesCols = db.prepare("PRAGMA table_info(ai_sessions)").all() as Array<{ name: string }>;
  if (!sesCols.some((c) => c.name === "active_project_id")) {
    db.exec("ALTER TABLE ai_sessions ADD COLUMN active_project_id TEXT;");
  }
  dbInstance = db;
  return db;
}
