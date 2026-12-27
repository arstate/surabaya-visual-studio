import "server-only";
import { randomUUID } from "node:crypto";
import { getDb } from "./connection";

export interface SavedCollection {
  id: string;
  name: string;
  description: string;
  createdById: string;
  createdBy: string;
  createdAt: string;
  itemCount: number;
}

export interface SavedSlideItem {
  id: string;
  mediaType: "image" | "video";
  url: string;
  thumbUrl: string;
}

export interface SavedReferenceItem {
  id: string;
  collectionId: string;
  collectionName: string;
  kind: "ig_post" | "fresh_idea";
  title: string;
  caption: string;
  sourceAccount: string;
  mediaType: "reel" | "carousel" | "photo";
  aspectRatio: "4:5" | "9:16" | "1:1";
  thumbUrl: string;
  mediaUrl: string;
  slides: SavedSlideItem[];
  permalink: string;
  likes: number;
  comments: number;
  ideaJson: string;
  savedById: string;
  savedBy: string;
  createdAt: string;
}

export interface CustomIgAccount {
  username: string;
  label: string;
  category: string;
  addedBy: string;
  createdAt: string;
}

function ensureDefaultCollection(): void {
  const db = getDb();
  const count = (db.prepare("SELECT COUNT(*) as c FROM saved_collections").get() as { c: number }).c;
  if (count === 0) {
    const now = new Date().toISOString();
    const insert = db.prepare(
      "INSERT INTO saved_collections (id, name, description, created_by_id, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?)",
    );
    insert.run("col-referensi-visual", "Referensi Visual & Feed", "Inspirasi layout carousel dan poster IG", "system", "Tim IKP", now);
    insert.run("col-ide-reels", "Bank Ide Reels", "Hook pembuka, transisi, dan konsep video pendek", "system", "Tim IKP", now);
  }
}

export function listSavedCollections(): SavedCollection[] {
  ensureDefaultCollection();
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT c.*, COUNT(r.id) AS item_count
       FROM saved_collections c
       LEFT JOIN saved_references r ON r.collection_id = c.id
       GROUP BY c.id
       ORDER BY c.created_at ASC`,
    )
    .all() as Array<{
    id: string;
    name: string;
    description: string;
    created_by_id: string;
    created_by: string;
    created_at: string;
    item_count: number;
  }>;
  return rows.map((r) => ({
    id: r.id,
    name: r.name,
    description: r.description,
    createdById: r.created_by_id,
    createdBy: r.created_by,
    createdAt: r.created_at,
    itemCount: Number(r.item_count || 0),
  }));
}

export function createSavedCollection(input: {
  name: string;
  description?: string;
  createdById: string;
  createdBy: string;
}): SavedCollection {
  ensureDefaultCollection();
  const db = getDb();
  const id = `col-${randomUUID().slice(0, 8)}`;
  const now = new Date().toISOString();
  db.prepare(
    "INSERT INTO saved_collections (id, name, description, created_by_id, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?)",
  ).run(id, input.name.trim(), (input.description || "").trim(), input.createdById, input.createdBy, now);
  return {
    id,
    name: input.name.trim(),
    description: (input.description || "").trim(),
    createdById: input.createdById,
    createdBy: input.createdBy,
    createdAt: now,
    itemCount: 0,
  };
}

export function deleteSavedCollection(collectionId: string): boolean {
  const db = getDb();
  const res = db.prepare("DELETE FROM saved_collections WHERE id = ?").run(collectionId);
  return res.changes > 0;
}

export function listSavedReferences(collectionId?: string): SavedReferenceItem[] {
  ensureDefaultCollection();
  const db = getDb();
  const sql = collectionId
    ? `SELECT r.*, c.name AS collection_name
       FROM saved_references r
       JOIN saved_collections c ON c.id = r.collection_id
       WHERE r.collection_id = ?
       ORDER BY r.created_at DESC`
    : `SELECT r.*, c.name AS collection_name
       FROM saved_references r
       JOIN saved_collections c ON c.id = r.collection_id
       ORDER BY r.created_at DESC`;
  const rows = (collectionId ? db.prepare(sql).all(collectionId) : db.prepare(sql).all()) as Array<{
    id: string;
    collection_id: string;
    collection_name: string;
    kind: string;
    title: string;
    caption: string;
    source_account: string;
    media_type: string;
    aspect_ratio: string;
    thumb_url: string;
    media_url: string;
    slides_json: string;
    permalink: string;
    likes: number;
    comments: number;
    idea_json: string;
    saved_by_id: string;
    saved_by: string;
    created_at: string;
  }>;

  return rows.map((r) => {
    let slides: SavedSlideItem[] = [];
    try {
      slides = JSON.parse(r.slides_json || "[]") as SavedSlideItem[];
    } catch {
      slides = [];
    }
    return {
      id: r.id,
      collectionId: r.collection_id,
      collectionName: r.collection_name,
      kind: r.kind === "fresh_idea" ? "fresh_idea" : "ig_post",
      title: r.title,
      caption: r.caption,
      sourceAccount: r.source_account,
      mediaType: r.media_type === "reel" ? "reel" : r.media_type === "carousel" ? "carousel" : "photo",
      aspectRatio: r.aspect_ratio === "9:16" ? "9:16" : r.aspect_ratio === "1:1" ? "1:1" : "4:5",
      thumbUrl: r.thumb_url,
      mediaUrl: r.media_url,
      slides,
      permalink: r.permalink,
      likes: Number(r.likes || 0),
      comments: Number(r.comments || 0),
      ideaJson: r.idea_json,
      savedById: r.saved_by_id,
      savedBy: r.saved_by,
      createdAt: r.created_at,
    };
  });
}

export function saveReferenceItem(input: {
  collectionId: string;
  kind: "ig_post" | "fresh_idea";
  title: string;
  caption?: string;
  sourceAccount?: string;
  mediaType?: "reel" | "carousel" | "photo";
  aspectRatio?: "4:5" | "9:16" | "1:1";
  thumbUrl?: string;
  mediaUrl?: string;
  slides?: SavedSlideItem[];
  permalink?: string;
  likes?: number;
  comments?: number;
  ideaJson?: string;
  savedById: string;
  savedBy: string;
}): SavedReferenceItem {
  ensureDefaultCollection();
  const db = getDb();
  const id = `ref-${randomUUID().slice(0, 10)}`;
  const now = new Date().toISOString();
  const col = db.prepare("SELECT id, name FROM saved_collections WHERE id = ?").get(input.collectionId) as
    | { id: string; name: string }
    | undefined;
  const targetColId = col?.id || "col-referensi-visual";
  const targetColName = col?.name || "Referensi Visual & Feed";

  db.prepare(
    `INSERT INTO saved_references (
      id, collection_id, kind, title, caption, source_account, media_type, aspect_ratio,
      thumb_url, media_url, slides_json, permalink, likes, comments, idea_json,
      saved_by_id, saved_by, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    id,
    targetColId,
    input.kind,
    input.title.trim().slice(0, 200),
    (input.caption || "").slice(0, 2000),
    input.sourceAccount || "",
    input.mediaType || "photo",
    input.aspectRatio || "4:5",
    input.thumbUrl || "",
    input.mediaUrl || "",
    JSON.stringify(input.slides ?? []),
    input.permalink || "",
    Number(input.likes || 0),
    Number(input.comments || 0),
    input.ideaJson || "",
    input.savedById,
    input.savedBy,
    now,
  );

  return {
    id,
    collectionId: targetColId,
    collectionName: targetColName,
    kind: input.kind,
    title: input.title.trim().slice(0, 200),
    caption: (input.caption || "").slice(0, 2000),
    sourceAccount: input.sourceAccount || "",
    mediaType: input.mediaType || "photo",
    aspectRatio: input.aspectRatio || "4:5",
    thumbUrl: input.thumbUrl || "",
    mediaUrl: input.mediaUrl || "",
    slides: input.slides ?? [],
    permalink: input.permalink || "",
    likes: Number(input.likes || 0),
    comments: Number(input.comments || 0),
    ideaJson: input.ideaJson || "",
    savedById: input.savedById,
    savedBy: input.savedBy,
    createdAt: now,
  };
}

export function deleteSavedReference(refId: string): boolean {
  const db = getDb();
  const res = db.prepare("DELETE FROM saved_references WHERE id = ?").run(refId);
  return res.changes > 0;
}

export function listCustomIgAccounts(): CustomIgAccount[] {
  const db = getDb();
  const rows = db
    .prepare("SELECT username, label, category, added_by, created_at FROM ig_ref_custom_accounts ORDER BY created_at DESC")
    .all() as Array<{
    username: string;
    label: string;
    category: string;
    added_by: string;
    created_at: string;
  }>;
  return rows.map((r) => ({
    username: r.username,
    label: r.label || `@${r.username}`,
    category: r.category || "Favorit Tim",
    addedBy: r.added_by,
    createdAt: r.created_at,
  }));
}

export function upsertCustomIgAccount(input: {
  username: string;
  category?: string;
  addedBy: string;
}): CustomIgAccount {
  const db = getDb();
  const clean = input.username.trim().replace(/^@+/, "").toLowerCase();
  const now = new Date().toISOString();
  const label = `@${clean}`;
  const cat = input.category || "Favorit Tim";
  db.prepare(
    `INSERT INTO ig_ref_custom_accounts (username, label, category, added_by, created_at)
     VALUES (?, ?, ?, ?, ?)
     ON CONFLICT(username) DO UPDATE SET category = excluded.category`,
  ).run(clean, label, cat, input.addedBy, now);
  return { username: clean, label, category: cat, addedBy: input.addedBy, createdAt: now };
}

export function deleteCustomIgAccount(username: string): boolean {
  const db = getDb();
  const clean = username.trim().replace(/^@+/, "").toLowerCase();
  const res = db.prepare("DELETE FROM ig_ref_custom_accounts WHERE username = ?").run(clean);
  return res.changes > 0;
}
