import "server-only";
import { randomBytes } from "node:crypto";
import { getDb } from "./connection";
import type {
  ChatAttachment,
  ChatMessage,
  ChatQuestionAnswer,
  ChatQuestionItem,
  ChatReferencedPost,
  ChatSessionDetail,
  ChatSessionSummary,
} from "@/types/studio";

export const AI_CONTEXT_WINDOW_TOKENS = 256_000;
export const AI_COMPACT_TRIGGER_TOKENS = 192_000;
export const AI_COMPACT_KEEP_TOKENS = 15_000;

export function estimateTokens(text: string): number {
  if (!text) return 0;
  return Math.ceil(text.length / 3.6);
}

/** Keep newest messages fitting within `keepTokens` (always keeping at least 2 newest if available). */
export function splitForCompaction<T extends { content: string }>(
  messages: T[],
  keepTokens = AI_COMPACT_KEEP_TOKENS,
  minKeep = 2,
): { toCompact: T[]; recent: T[] } {
  if (messages.length <= minKeep) {
    return { toCompact: [], recent: messages };
  }
  let acc = 0;
  let splitIdx = messages.length;
  for (let i = messages.length - 1; i >= 0; i--) {
    const t = estimateTokens(messages[i].content) + 8;
    const kept = messages.length - splitIdx;
    if (kept >= minKeep && acc + t > keepTokens) break;
    acc += t;
    splitIdx = i;
  }
  return {
    toCompact: messages.slice(0, splitIdx),
    recent: messages.slice(splitIdx),
  };
}

interface RawAiSessionRow {
  id: string;
  profile_id: string;
  title: string;
  model: string;
  active_project_id?: string | null;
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
  referenced_posts_json?: string;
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
    activeProjectId: r.active_project_id || null,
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
  const parsedRefs = safeJsonParse<ChatReferencedPost[] | undefined>(
    r.referenced_posts_json || "[]",
    undefined,
  );
  const parsedActionsRaw = safeJsonParse<unknown>(r.actions_json, undefined);
  const parsedActions = Array.isArray(parsedActionsRaw)
    ? (parsedActionsRaw as ChatMessage["actions"])
    : undefined;
  const wrappedObj =
    parsedActionsRaw && typeof parsedActionsRaw === "object" && !Array.isArray(parsedActionsRaw)
      ? (parsedActionsRaw as {
          actions?: unknown;
          questions?: unknown;
          questionAnswers?: unknown;
          questionStatus?: unknown;
          hiddenFromBubble?: unknown;
        })
      : undefined;
  const parsedQuestions =
    wrappedObj && Array.isArray(wrappedObj.questions)
      ? (wrappedObj.questions as ChatQuestionItem[])
      : undefined;
  const wrappedActions =
    wrappedObj && Array.isArray(wrappedObj.actions)
      ? (wrappedObj.actions as ChatMessage["actions"])
      : undefined;
  const parsedQuestionAnswers =
    wrappedObj && Array.isArray(wrappedObj.questionAnswers)
      ? (wrappedObj.questionAnswers as ChatQuestionAnswer[])
      : undefined;
  const parsedQuestionStatus =
    wrappedObj?.questionStatus === "answered" || wrappedObj?.questionStatus === "skipped"
      ? wrappedObj.questionStatus
      : undefined;
  const parsedHiddenFromBubble = wrappedObj?.hiddenFromBubble === true ? true : undefined;
  return {
    id: r.id,
    role: r.role === "user" ? "user" : "assistant",
    content: r.content,
    tool: r.tool || undefined,
    attachments:
      Array.isArray(parsedAttachments) && parsedAttachments.length > 0
        ? parsedAttachments
        : undefined,
    referencedPosts:
      Array.isArray(parsedRefs) && parsedRefs.length > 0 ? parsedRefs : undefined,
    actions: parsedActions ?? wrappedActions,
    questions: parsedQuestions && parsedQuestions.length > 0 ? parsedQuestions : undefined,
    questionAnswers:
      parsedQuestionAnswers && parsedQuestionAnswers.length > 0 ? parsedQuestionAnswers : undefined,
    questionStatus: parsedQuestionStatus,
    hiddenFromBubble: parsedHiddenFromBubble,
    trace: safeJsonParse<ChatMessage["trace"]>(r.trace_json, undefined),
    model: r.model || undefined,
    createdAt: r.created_at,
  };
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
    ON CONFLICT(filename) DO NOTHING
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

export function listAiSessions(profileId: string): ChatSessionSummary[] {
  const db = getDb();
  const rows = db
    .prepare(`
      SELECT s.id, s.profile_id, s.title, s.model, s.active_project_id, s.compact_summary, s.compacted_until_idx,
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
      SELECT s.id, s.profile_id, s.title, s.model, s.active_project_id, s.compact_summary, s.compacted_until_idx,
             s.token_estimate, s.created_at, s.updated_at,
             (SELECT COUNT(*) FROM ai_messages m WHERE m.session_id = s.id) AS msg_count
      FROM ai_sessions s
      WHERE s.id = ? AND s.profile_id = ?
    `)
    .get(sessionId, profileId) as unknown as RawAiSessionRow | undefined;
  if (!row) return null;
  const messages = db
    .prepare(
      "SELECT id, session_id, seq, role, content, tool, attachments_json, referenced_posts_json, actions_json, trace_json, model, created_at FROM ai_messages WHERE session_id = ? ORDER BY seq ASC",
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
  const id = `ses_${Date.now().toString(36)}_${randomBytes(4).toString("hex")}`;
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

export function setAiSessionActiveProject(
  sessionId: string,
  profileId: string,
  activeProjectId: string | null,
): boolean {
  const db = getDb();
  const now = new Date().toISOString();
  const res = db
    .prepare("UPDATE ai_sessions SET active_project_id = ?, updated_at = ? WHERE id = ? AND profile_id = ?")
    .run(activeProjectId, now, sessionId, profileId);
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
  const createdAt = msg.createdAt || new Date().toISOString();
  db.exec("BEGIN IMMEDIATE");
  try {
    const owner = db
      .prepare(
        "SELECT id, title, msg_count FROM (SELECT s.id, s.title, (SELECT COUNT(*) FROM ai_messages m WHERE m.session_id = s.id) AS msg_count FROM ai_sessions s WHERE s.id = ? AND s.profile_id = ?)",
      )
      .get(sessionId, profileId) as { id: string; title: string; msg_count: number } | undefined;
    if (!owner) {
      db.exec("ROLLBACK");
      return null;
    }

    const maxRow = db
      .prepare("SELECT COALESCE(MAX(seq), 0) AS max_seq FROM ai_messages WHERE session_id = ?")
      .get(sessionId) as { max_seq: number };
    const seq = Number(maxRow?.max_seq ?? 0) + 1;
    const id = msg.id || `m_${Date.now().toString(36)}_${randomBytes(4).toString("hex")}_${seq}`;

    const hasMetaWrapper =
      Boolean(msg.questions && msg.questions.length > 0) ||
      Boolean(msg.questionAnswers && msg.questionAnswers.length > 0) ||
      Boolean(msg.questionStatus) ||
      Boolean(msg.hiddenFromBubble);
    const actionsPayload = hasMetaWrapper
      ? {
          actions: msg.actions ?? [],
          ...(msg.questions && msg.questions.length > 0 ? { questions: msg.questions } : {}),
          ...(msg.questionAnswers && msg.questionAnswers.length > 0
            ? { questionAnswers: msg.questionAnswers }
            : {}),
          ...(msg.questionStatus ? { questionStatus: msg.questionStatus } : {}),
          ...(msg.hiddenFromBubble ? { hiddenFromBubble: true } : {}),
        }
      : (msg.actions ?? []);
    db.prepare(`
      INSERT INTO ai_messages (id, session_id, seq, role, content, tool, attachments_json, referenced_posts_json, actions_json, trace_json, model, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      id,
      sessionId,
      seq,
      msg.role,
      msg.content,
      msg.tool || "",
      JSON.stringify(msg.attachments ?? []),
      JSON.stringify(msg.referencedPosts ?? []),
      JSON.stringify(actionsPayload),
      JSON.stringify(msg.trace ?? []),
      msg.model || "",
      createdAt,
    );

    const shouldRetitle =
      msg.role === "user" &&
      Number(owner.msg_count) === 0 &&
      (!owner.title || owner.title === "Sesi Baru");
    if (shouldRetitle) {
      const autoTitle = msg.content.replace(/\s+/g, " ").trim().slice(0, 56);
      db.prepare("UPDATE ai_sessions SET title = ?, updated_at = ? WHERE id = ?").run(
        autoTitle || "Sesi Baru",
        createdAt,
        sessionId,
      );
    } else {
      db.prepare("UPDATE ai_sessions SET updated_at = ? WHERE id = ?").run(createdAt, sessionId);
    }

    db.exec("COMMIT");
    return {
      seq,
      message: {
        id,
        role: msg.role,
        content: msg.content,
        tool: msg.tool,
        attachments: msg.attachments && msg.attachments.length > 0 ? msg.attachments : undefined,
        referencedPosts:
          msg.referencedPosts && msg.referencedPosts.length > 0 ? msg.referencedPosts : undefined,
        actions: msg.actions,
        questions: msg.questions && msg.questions.length > 0 ? msg.questions : undefined,
        questionAnswers:
          msg.questionAnswers && msg.questionAnswers.length > 0 ? msg.questionAnswers : undefined,
        questionStatus: msg.questionStatus,
        hiddenFromBubble: msg.hiddenFromBubble ? true : undefined,
        trace: msg.trace,
        model: msg.model,
        createdAt,
      },
    };
  } catch (err) {
    db.exec("ROLLBACK");
    throw err;
  }
}

export function updateAiMessageQuestionState(
  sessionId: string,
  profileId: string,
  messageId: string,
  patch: { questionAnswers: ChatQuestionAnswer[]; questionStatus: "answered" | "skipped" },
): boolean {
  const db = getDb();
  const row = db
    .prepare(
      `SELECT m.id, m.actions_json
       FROM ai_messages m
       JOIN ai_sessions s ON s.id = m.session_id
       WHERE m.id = ? AND m.session_id = ? AND s.profile_id = ? AND m.role = 'assistant'`,
    )
    .get(messageId, sessionId, profileId) as { id: string; actions_json: string } | undefined;
  if (!row) return false;
  const parsed = safeJsonParse<unknown>(row.actions_json, undefined);
  const baseObj =
    parsed && typeof parsed === "object" && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : { actions: Array.isArray(parsed) ? parsed : [] };
  const nextObj = {
    ...baseObj,
    questionAnswers: patch.questionAnswers,
    questionStatus: patch.questionStatus,
  };
  const res = db
    .prepare("UPDATE ai_messages SET actions_json = ? WHERE id = ? AND session_id = ?")
    .run(JSON.stringify(nextObj), messageId, sessionId);
  return Number(res.changes || 0) > 0;
}

export function truncateAiMessagesFrom(
  sessionId: string,
  profileId: string,
  messageId: string,
): { removedCount: number } {
  const db = getDb();
  db.exec("BEGIN IMMEDIATE");
  try {
    const owner = db
      .prepare("SELECT id, compacted_until_idx FROM ai_sessions WHERE id = ? AND profile_id = ?")
      .get(sessionId, profileId) as { id: string; compacted_until_idx: number } | undefined;
    if (!owner) {
      db.exec("ROLLBACK");
      return { removedCount: 0 };
    }
    const target = db
      .prepare("SELECT seq FROM ai_messages WHERE id = ? AND session_id = ?")
      .get(messageId, sessionId) as { seq: number } | undefined;
    if (!target) {
      db.exec("ROLLBACK");
      return { removedCount: 0 };
    }
    const res = db
      .prepare("DELETE FROM ai_messages WHERE session_id = ? AND seq >= ?")
      .run(sessionId, target.seq);
    // Reset compaction state if truncated message falls within or before compacted range
    if (target.seq <= Number(owner.compacted_until_idx || 0)) {
      db.prepare(
        "UPDATE ai_sessions SET compact_summary = '', compacted_until_idx = 0, updated_at = ? WHERE id = ? AND profile_id = ?",
      ).run(new Date().toISOString(), sessionId, profileId);
    }
    db.exec("COMMIT");
    return { removedCount: Number(res.changes || 0) };
  } catch (err) {
    db.exec("ROLLBACK");
    throw err;
  }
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
): boolean {
  const db = getDb();
  const prev = db
    .prepare("SELECT compact_summary, compacted_until_idx, model FROM ai_sessions WHERE id = ? AND profile_id = ?")
    .get(sessionId, profileId) as
    | { compact_summary: string; compacted_until_idx: number; model: string }
    | undefined;
  if (!prev) return false;
    const prevCutoff = Number(prev.compacted_until_idx || 0);
  const nextCutoff = patch.compactedUntilIdx !== undefined ? patch.compactedUntilIdx : prevCutoff;
  const nowIso = new Date().toISOString();
  const nextModel = patch.model ?? prev.model;
  const res =
    patch.compactSummary !== undefined
      ? db
          .prepare(
            "UPDATE ai_sessions SET compact_summary = ?, compacted_until_idx = ?, token_estimate = ?, model = ?, updated_at = ? WHERE id = ? AND profile_id = ? AND compacted_until_idx = ?",
          )
          .run(
            patch.compactSummary,
            nextCutoff,
            patch.tokenEstimate,
            nextModel,
            nowIso,
            sessionId,
            profileId,
            prevCutoff,
          )
      : db
          .prepare(
            "UPDATE ai_sessions SET token_estimate = ?, model = ?, updated_at = ? WHERE id = ? AND profile_id = ? AND compacted_until_idx <= ?",
          )
          .run(patch.tokenEstimate, nextModel, nowIso, sessionId, profileId, nextCutoff);
  return Number(res.changes || 0) > 0;
}

export function searchAiMessagesByProfile(
  profileId: string,
  query: string,
  options: { excludeSessionId?: string; limit?: number } = {},
): Array<{
  sessionId: string;
  sessionTitle: string;
  role: string;
  snippet: string;
  createdAt: string;
}> {
  const cleanQuery = (query || "").trim();
  if (!cleanQuery || !profileId) return [];
  const limit = Math.min(Math.max(Number(options.limit || 8), 1), 20);
  const escaped = cleanQuery.replace(/[\\%_]/g, "\\$&");
  const pattern = `%${escaped}%`;
  const db = getDb();

  const rows = (
    options.excludeSessionId
      ? db
          .prepare(`
            SELECT m.session_id, s.title AS session_title, m.role, m.content, m.created_at
            FROM ai_messages m
            INNER JOIN ai_sessions s ON s.id = m.session_id
            WHERE s.profile_id = ? AND m.session_id != ?
              AND m.content LIKE ? ESCAPE '\\'
              AND LOWER(m.model) NOT LIKE '%offline%'
            ORDER BY m.created_at DESC
            LIMIT ?
          `)
          .all(profileId, options.excludeSessionId, pattern, limit)
      : db
          .prepare(`
            SELECT m.session_id, s.title AS session_title, m.role, m.content, m.created_at
            FROM ai_messages m
            INNER JOIN ai_sessions s ON s.id = m.session_id
            WHERE s.profile_id = ?
              AND m.content LIKE ? ESCAPE '\\'
              AND LOWER(m.model) NOT LIKE '%offline%'
            ORDER BY m.created_at DESC
            LIMIT ?
          `)
          .all(profileId, pattern, limit)
  ) as Array<{
    session_id: string;
    session_title: string;
    role: string;
    content: string;
    created_at: string;
  }>;

  const lower = cleanQuery.toLowerCase();
  return rows.map((r) => {
    const idx = r.content.toLowerCase().indexOf(lower);
    const start = idx > 80 ? idx - 80 : 0;
    const snippet = r.content.slice(start, start + 260).replace(/\s+/g, " ").trim();
    return {
      sessionId: r.session_id,
      sessionTitle: r.session_title,
      role: r.role,
      snippet: start > 0 ? `…${snippet}` : snippet,
      createdAt: r.created_at,
    };
  });
}
