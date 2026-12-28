import "server-only";
import { getDb } from "./connection";
import type { ArchivePost, MonthSyncStatus, RadarIssue } from "@/types/studio";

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

export function getPostByCodeFromSqlite(code: string): ArchivePost | null {
  const clean = (code || "").trim();
  if (!clean) return null;
  const db = getDb();
  const row = db
    .prepare(
      "SELECT code, date, media_type, title, caption, likes, comments, plays, thumb, full_url, permalink, source FROM ig_posts WHERE code = ? LIMIT 1",
    )
    .get(clean) as
    | {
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
      }
    | undefined;
  if (!row) return null;
  return {
    code: row.code,
    date: row.date,
    mediaType: row.media_type,
    title: row.title,
    caption: row.caption,
    likes: Number(row.likes || 0),
    comments: Number(row.comments || 0),
    plays: row.plays === null || row.plays === undefined ? null : Number(row.plays),
    thumb: row.thumb,
    full: row.full_url,
    permalink: row.permalink,
    source: row.source === "live" ? "live" : "archive",
  };
}

export function upsertSinglePostToSqlite(post: ArchivePost): void {
  if (!post.code) return;
  const db = getDb();
  const now = new Date().toISOString();
  db.prepare(`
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
  `).run(
    post.code,
    post.date || "",
    post.mediaType || "photo",
    post.title || "",
    post.caption || "",
    Number(post.likes || 0),
    Number(post.comments || 0),
    post.plays === null || post.plays === undefined ? null : Number(post.plays),
    post.thumb || "",
    post.full || "",
    post.permalink || "",
    post.source === "live" ? "live" : "archive",
    now,
  );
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
