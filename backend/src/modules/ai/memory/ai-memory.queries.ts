import type { EntityManager } from 'typeorm';
import type { Scope } from '../../../common/rbac.js';
import { rowsOf } from '../../../core/persistence/sql.js';
import type { PseudonymMap } from '../privacy/pseudonymizer.rules.js';
import type { Memory, MemoryKind } from './ai-memory.rules.js';
import { MAX_MEMORIES } from './ai-memory.rules.js';

export interface MemoryRow extends Memory {
  source: 'AI' | 'USER';
  updatedAt: Date;
}

/** A conversation the assistant may learn from. */
export interface QuietConversation {
  id: string;
  pseudonyms: PseudonymMap;
  /** As text, to the microsecond: a JS Date would cut it and re-read the last message. */
  learntUntil: string | null;
  updatedAt: Date;
}

export interface LearningMessage {
  role: 'USER' | 'ASSISTANT';
  content: string;
  feedback: string | null;
  feedbackReason: string | null;
  at: string;
}

/** The user's memories, newest first; `db` must already be pinned to the user. */
export function memoriesOf(
  db: EntityManager,
  userId: string,
): Promise<MemoryRow[]> {
  return rowsOf<MemoryRow>(
    db,
    `SELECT id, kind, content, source, updated_at AS "updatedAt" FROM ai_memories
      WHERE user_id = $1 ORDER BY updated_at DESC, id LIMIT ${MAX_MEMORIES}`,
    [userId],
  );
}

export async function insertMemory(
  db: EntityManager,
  memory: {
    tenantId: string;
    userId: string;
    kind: MemoryKind;
    content: string;
    source: 'AI' | 'USER';
    conversationId?: string;
  },
): Promise<string> {
  const [row] = await rowsOf<{ id: string }>(
    db,
    `INSERT INTO ai_memories (tenant_id, user_id, kind, content, source, source_conversation_id)
     VALUES ($1, $2, $3, $4, $5, $6) RETURNING id`,
    [
      memory.tenantId,
      memory.userId,
      memory.kind,
      memory.content,
      memory.source,
      memory.conversationId ?? null,
    ],
  );
  return row.id;
}

/** The user rewrites one of their memories; false when it is not theirs. */
export async function rewriteMemory(
  db: EntityManager,
  userId: string,
  id: string,
  kind: MemoryKind,
  content: string,
): Promise<boolean> {
  const updated = await rowsOf<{ id: string }>(
    db,
    `UPDATE ai_memories SET kind = $3, content = $4, source = 'USER'
      WHERE id = $1 AND user_id = $2 RETURNING id`,
    [id, userId, kind, content],
  );
  return updated.length > 0;
}

/** The assistant updates what it learnt, from a conversation. */
export async function relearnMemory(
  db: EntityManager,
  userId: string,
  id: string,
  content: string,
  conversationId: string,
): Promise<void> {
  await db.query(
    `UPDATE ai_memories SET content = $3, source = 'AI', source_conversation_id = $4
      WHERE id = $1 AND user_id = $2`,
    [id, userId, content, conversationId],
  );
}

/** Deletes one memory of the user; false when it is not theirs. */
export async function deleteMemory(
  db: EntityManager,
  userId: string,
  id: string,
): Promise<boolean> {
  const deleted = await rowsOf<{ id: string }>(
    db,
    `DELETE FROM ai_memories WHERE id = $1 AND user_id = $2 RETURNING id`,
    [id, userId],
  );
  return deleted.length > 0;
}

/** Deletes every memory of the user; returns how many. */
export async function deleteAllMemories(
  db: EntityManager,
  userId: string,
): Promise<number> {
  const deleted = await rowsOf<{ id: string }>(
    db,
    `DELETE FROM ai_memories WHERE user_id = $1 RETURNING id`,
    [userId],
  );
  return deleted.length;
}

/**
 * Decided 30/11/2026 (slice 7e): the assistant forgets what it learnt about someone who leaves.
 * The memories are the user's alone (RLS on app_user()), so the transaction acts as them for this
 * one statement. Registered with the users module, which archives the account (section 6.2).
 */
export async function forgetAiMemories(
  db: EntityManager,
  scope: Scope,
  userId: string,
): Promise<void> {
  await db.query(`SELECT set_config('app.user_id', $1, true)`, [userId]);
  await db.query(
    `DELETE FROM ai_memories WHERE tenant_id = $1 AND user_id = $2`,
    [scope.tenantId, userId],
  );
  await db.query(`SELECT set_config('app.user_id', '', true)`);
}

/**
 * The user's conversations that went quiet: their last message is older than `idleMinutes` and
 * newer than what was learnt. `skip` is the conversation just answered.
 */
export function quietConversations(
  db: EntityManager,
  userId: string,
  skip: string,
  idleMinutes: number,
  limit: number,
): Promise<QuietConversation[]> {
  return rowsOf<QuietConversation>(
    db,
    `SELECT c.id, c.pseudonyms, c.learnt_until::text AS "learntUntil", c.updated_at AS "updatedAt"
       FROM ai_conversations c
       JOIN LATERAL (
         SELECT max(m.created_at) AS last FROM ai_messages m WHERE m.conversation_id = c.id
       ) latest ON true
      WHERE c.user_id = $1 AND c.id <> $2
        -- Quiet: its last message is old enough, and newer than what was learnt
        AND latest.last < now() - interval '${idleMinutes} minutes'
        AND latest.last > coalesce(c.learnt_until, '-infinity'::timestamptz)
      ORDER BY latest.last LIMIT ${limit}`,
    [userId, skip],
  );
}

/** The messages of a conversation after what was learnt, oldest first. */
export function messagesToLearn(
  db: EntityManager,
  conversation: QuietConversation,
  limit: number,
): Promise<LearningMessage[]> {
  return rowsOf<LearningMessage>(
    db,
    `SELECT role, content, feedback, feedback_reason AS "feedbackReason",
            created_at::text AS at
       FROM ai_messages
      WHERE conversation_id = $1 AND created_at > coalesce($2, '-infinity'::timestamptz)
      ORDER BY created_at, id LIMIT ${limit}`,
    [conversation.id, conversation.learntUntil],
  );
}

export async function markLearnt(
  db: EntityManager,
  conversationId: string,
  until: Date | string,
): Promise<void> {
  await db.query(
    `UPDATE ai_conversations SET learnt_until = $2 WHERE id = $1`,
    [conversationId, until],
  );
}

/**
 * The usage row of one learning call. It takes the assistant kind from the conversation, so
 * nothing is written when the conversation was deleted meanwhile.
 */
export async function insertLearningUsage(
  db: EntityManager,
  row: {
    tenantId: string;
    userId: string;
    conversationId: string;
    provider: string;
    model: string;
    input: number;
    cacheRead: number;
    cacheWrite: number;
    output: number;
    reasoning: number;
    estimated: boolean;
  },
): Promise<void> {
  await db.query(
    `INSERT INTO ai_usage
       (tenant_id, user_id, conversation_id, agent_kind, feature, tier, provider, model,
        input_tokens, cache_read_tokens, cache_write_tokens, output_tokens,
        reasoning_tokens, estimated)
     SELECT $1, $2, $3, agent_kind, 'MEMORY', 'FAST', $4, $5, $6, $7, $8, $9, $10, $11
       FROM ai_conversations WHERE id = $3`,
    [
      row.tenantId,
      row.userId,
      row.conversationId,
      row.provider,
      row.model,
      row.input,
      row.cacheRead,
      row.cacheWrite,
      row.output,
      row.reasoning,
      row.estimated,
    ],
  );
}
