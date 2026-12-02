import type { EntityManager } from 'typeorm';
import { rowsOf } from '../../../core/persistence/sql.js';
import type { PseudonymMap } from '../privacy/pseudonymizer.rules.js';
import type {
  ConversationRow,
  MessageRow,
  Preferences,
} from './ai-chat.types.js';

export type {
  ConversationRow,
  MessageRow,
  Preferences,
} from './ai-chat.types.js';

const CONVERSATION_COLUMNS = `id, agent_kind AS "agentId", context, context_ref AS "contextRef",
  title, pseudonyms, summary, summary_until::text AS "summaryUntil", updated_at AS "updatedAt"`;
const MESSAGE_COLUMNS = `id, role, content, task, provider, model, feedback,
  feedback_reason AS "feedbackReason", created_at AS "createdAt"`;

export async function findConversation(
  db: EntityManager,
  userId: string,
  id: string,
  lock = false,
): Promise<ConversationRow | undefined> {
  const [row] = await rowsOf<ConversationRow>(
    db,
    `SELECT ${CONVERSATION_COLUMNS} FROM ai_conversations
      WHERE id = $1 AND user_id = $2 ${lock ? 'FOR UPDATE' : ''}`,
    [id, userId],
  );
  return row;
}

/** The user's conversations on one screen, newest first. */
export function listConversations(
  db: EntityManager,
  userId: string,
  context: string,
  ref: string | null,
  limit: number,
) {
  return rowsOf<Omit<ConversationRow, 'pseudonyms' | 'summary'>>(
    db,
    `SELECT id, agent_kind AS "agentId", context, context_ref AS "contextRef", title,
            updated_at AS "updatedAt"
       FROM ai_conversations
      WHERE user_id = $1 AND context = $2 AND context_ref IS NOT DISTINCT FROM $3
      ORDER BY updated_at DESC LIMIT ${limit}`,
    [userId, context, ref],
  );
}

export async function insertConversation(
  db: EntityManager,
  conversation: {
    tenantId: string;
    userId: string;
    agentKind: string;
    context: string;
    contextRef: string | null;
  },
): Promise<string> {
  const [row] = await rowsOf<{ id: string }>(
    db,
    `INSERT INTO ai_conversations (tenant_id, user_id, agent_kind, context, context_ref, title)
     VALUES ($1, $2, $3, $4, $5, '') RETURNING id`,
    [
      conversation.tenantId,
      conversation.userId,
      conversation.agentKind,
      conversation.context,
      conversation.contextRef,
    ],
  );
  return row.id;
}

export async function deleteConversation(
  db: EntityManager,
  id: string,
): Promise<void> {
  await db.query(`DELETE FROM ai_conversations WHERE id = $1`, [id]);
}

/** Deletes every conversation of the user; returns how many. */
export async function deleteUserConversations(
  db: EntityManager,
  userId: string,
): Promise<number> {
  const deleted = await rowsOf<{ id: string }>(
    db,
    `DELETE FROM ai_conversations WHERE user_id = $1 RETURNING id`,
    [userId],
  );
  return deleted.length;
}

/** Every message of a conversation, oldest first. */
export function conversationMessages(
  db: EntityManager,
  conversationId: string,
): Promise<MessageRow[]> {
  return rowsOf<MessageRow>(
    db,
    `SELECT ${MESSAGE_COLUMNS} FROM ai_messages
      WHERE conversation_id = $1 ORDER BY created_at, id`,
    [conversationId],
  );
}

/** The newest `count` messages of a conversation, oldest first. */
export async function recentMessages(
  db: EntityManager,
  conversationId: string,
  count: number,
): Promise<MessageRow[]> {
  const rows = await rowsOf<MessageRow>(
    db,
    `SELECT ${MESSAGE_COLUMNS} FROM ai_messages WHERE conversation_id = $1
      ORDER BY created_at DESC, id DESC LIMIT ${count}`,
    [conversationId],
  );
  return rows.reverse();
}

/** Messages older than `before` that the running summary (up to `after`) does not cover. */
export async function countUnsummarised(
  db: EntityManager,
  conversationId: string,
  before: Date,
  after: string | null,
): Promise<number> {
  const [{ n }] = await rowsOf<{ n: number }>(
    db,
    `SELECT count(*)::int AS n FROM ai_messages
      WHERE conversation_id = $1 AND created_at < $2
        AND created_at > coalesce($3, '-infinity'::timestamptz)`,
    [conversationId, before, after],
  );
  return n;
}

/** The question as typed (AI-20), and the conversation's title when it has none yet (AI-35). */
export async function insertQuestion(
  db: EntityManager,
  question: {
    tenantId: string;
    conversationId: string;
    userId: string;
    text: string;
    title: string;
  },
): Promise<void> {
  await db.query(
    `INSERT INTO ai_messages (tenant_id, conversation_id, user_id, role, content)
     VALUES ($1, $2, $3, 'USER', $4)`,
    [
      question.tenantId,
      question.conversationId,
      question.userId,
      question.text,
    ],
  );
  await db.query(
    `UPDATE ai_conversations
        SET title = CASE WHEN title = '' THEN $2 ELSE title END
      WHERE id = $1`,
    [question.conversationId, question.title],
  );
}

export async function insertAnswer(
  db: EntityManager,
  answer: {
    tenantId: string;
    conversationId: string;
    userId: string;
    content: string;
    task: string;
    provider: string;
    model: string;
  },
): Promise<string> {
  const [saved] = await rowsOf<{ id: string }>(
    db,
    `INSERT INTO ai_messages
       (tenant_id, conversation_id, user_id, role, content, task, provider, model)
     VALUES ($1, $2, $3, 'ASSISTANT', $4, $5, $6, $7) RETURNING id`,
    [
      answer.tenantId,
      answer.conversationId,
      answer.userId,
      answer.content,
      answer.task,
      answer.provider,
      answer.model,
    ],
  );
  return saved.id;
}

/** AI-20: the conversation's token map, and its last activity. */
export async function savePseudonyms(
  db: EntityManager,
  conversationId: string,
  map: PseudonymMap,
): Promise<void> {
  await db.query(
    `UPDATE ai_conversations SET pseudonyms = $2, updated_at = now() WHERE id = $1`,
    [conversationId, JSON.stringify(map)],
  );
}

/** Slice 7b-4: sets or clears the 👍 / 👎 of an answer; false when there is no such answer. */
export async function setFeedback(
  db: EntityManager,
  conversationId: string,
  messageId: string,
  value: 'UP' | 'DOWN' | null,
  reason: string | null,
): Promise<boolean> {
  const updated = await rowsOf<{ id: string }>(
    db,
    `UPDATE ai_messages
        SET feedback = $3, feedback_reason = $4,
            feedback_at = CASE WHEN $3::text IS NULL THEN NULL ELSE now() END
      WHERE id = $1 AND conversation_id = $2 AND role = 'ASSISTANT'
      RETURNING id`,
    [messageId, conversationId, value, reason],
  );
  return updated.length > 0;
}

/** When the newest `count` messages start: older ones are left to the summary. */
export async function windowStart(
  db: EntityManager,
  conversationId: string,
  count: number,
): Promise<Date | undefined> {
  const window = await rowsOf<{ createdAt: Date }>(
    db,
    `SELECT created_at AS "createdAt" FROM ai_messages WHERE conversation_id = $1
      ORDER BY created_at DESC, id DESC LIMIT ${count}`,
    [conversationId],
  );
  return window.at(-1)?.createdAt;
}

/** The messages between the summary (`after`) and the window (`before`), oldest first. */
export function messagesToSummarise(
  db: EntityManager,
  conversationId: string,
  before: Date,
  after: string | null,
): Promise<(MessageRow & { at: string })[]> {
  return rowsOf<MessageRow & { at: string }>(
    db,
    `SELECT ${MESSAGE_COLUMNS}, created_at::text AS at FROM ai_messages
      WHERE conversation_id = $1 AND created_at < $2
        AND created_at > coalesce($3, '-infinity'::timestamptz)
      ORDER BY created_at, id`,
    [conversationId, before, after],
  );
}

export async function saveSummary(
  db: EntityManager,
  conversationId: string,
  summary: string,
  until: string,
): Promise<void> {
  await db.query(
    `UPDATE ai_conversations SET summary = $2, summary_until = $3 WHERE id = $1`,
    [conversationId, summary, until],
  );
}

export async function readPreferences(
  db: EntityManager,
  userId: string,
): Promise<Preferences | undefined> {
  const [row] = await rowsOf<Preferences>(
    db,
    `SELECT suggestions, memory FROM ai_preferences WHERE user_id = $1`,
    [userId],
  );
  return row;
}

/** Only the preferences given change; the others keep their value (on for a new row). */
export async function savePreferences(
  db: EntityManager,
  tenantId: string,
  userId: string,
  preferences: Partial<Preferences>,
): Promise<void> {
  await db.query(
    `INSERT INTO ai_preferences (tenant_id, user_id, suggestions, memory)
     VALUES ($1, $2, coalesce($3, true), coalesce($4, true))
     ON CONFLICT (tenant_id, user_id) DO UPDATE
       SET suggestions = coalesce($3, ai_preferences.suggestions),
           memory = coalesce($4, ai_preferences.memory)`,
    [
      tenantId,
      userId,
      preferences.suggestions ?? null,
      preferences.memory ?? null,
    ],
  );
}
