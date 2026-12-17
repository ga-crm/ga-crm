import type { EntityManager } from 'typeorm';
import { rowsOf } from '../../../core/persistence/sql.js';
import type { ChatRole } from './chat.rules.js';
import type {
  ChatMember,
  ConversationListRow,
  MessageRow,
  ReviewRow,
  SearchRow,
} from './chat.types.js';

/**
 * The statements of chat that join the published columns of `users` (docs/kien-truc-backend.md,
 * section 6.3: id, name, status) to show members and senders; look-ups by id go through
 * users.api.ts. The statements on chat's own tables alone are in the .queries.ts of each capability.
 */

const MESSAGE_COLUMNS = `m.conversation_id, m.seq, m.id, m.sender_id, u.name AS sender_name, m.kind,
  m.body, m.data, m.mentions, m.edited_at, m.deleted_at, m.created_at`;

/** The user's conversations, pinned first then the most recent, with the last message. */
export function conversationRows(
  db: EntityManager,
  tenantId: string,
  userId: string,
): Promise<ConversationListRow[]> {
  return rowsOf(
    db,
    `SELECT c.id, c.kind, c.title, c.last_seq, c.last_message_at, c.created_at,
            cm.role, cm.joined_seq, cm.last_read_seq, cm.muted, cm.pinned_at,
            (SELECT count(*)::int FROM conversation_members x
              WHERE x.conversation_id = c.id AND x.left_at IS NULL) AS member_count,
            other.id AS other_id, other.name AS other_name, other.status AS other_status,
            lm.seq AS lm_seq, lm.kind AS lm_kind, lm.body AS lm_body, lm.data AS lm_data,
            lm.sender_id AS lm_sender_id, su.name AS lm_sender_name,
            lm.deleted_at AS lm_deleted_at, lm.created_at AS lm_created_at
       FROM conversation_members cm
       JOIN conversations c ON c.id = cm.conversation_id
       LEFT JOIN LATERAL (
         SELECT u.id, u.name, u.status FROM conversation_members o JOIN users u ON u.id = o.user_id
          WHERE c.kind = 'DIRECT' AND o.conversation_id = c.id AND o.user_id <> cm.user_id
          LIMIT 1) other ON true
       LEFT JOIN messages lm
         ON lm.conversation_id = c.id AND lm.seq = c.last_seq AND c.last_seq > cm.joined_seq
       LEFT JOIN users su ON su.id = lm.sender_id
      WHERE cm.tenant_id = $1 AND cm.user_id = $2 AND cm.left_at IS NULL
        -- An empty one-to-one shows only to whoever opened it
        AND (c.kind = 'GROUP' OR c.last_seq > 0 OR c.created_by = cm.user_id)
        -- Deleted on their side: back only with a newer message (decided 18/12/2026)
        AND (cm.cleared_seq IS NULL OR c.last_seq > cm.cleared_seq)
      ORDER BY cm.pinned_at DESC NULLS LAST, coalesce(c.last_message_at, c.created_at) DESC
      LIMIT 200`,
    [tenantId, userId],
  );
}

/** Current members, in the order they joined. */
export async function currentMembers(
  db: EntityManager,
  id: string,
): Promise<ChatMember[]> {
  const rows = await rowsOf<{
    user_id: string;
    name: string;
    role: ChatRole;
    last_read_seq: string;
    status: string;
  }>(
    db,
    `SELECT cm.user_id, u.name, cm.role, cm.last_read_seq, u.status
       FROM conversation_members cm JOIN users u ON u.id = cm.user_id
      WHERE cm.conversation_id = $1 AND cm.left_at IS NULL
      ORDER BY cm.joined_at, cm.user_id`,
    [id],
  );
  return rows.map((row) => ({
    id: row.user_id,
    name: row.name,
    role: row.role,
    lastReadSeq: Number(row.last_read_seq),
    active: row.status === 'ACTIVE',
  }));
}

/** A message the sender already sent with this clientMsgId, if any. */
export async function messageByClientId(
  db: EntityManager,
  id: string,
  senderId: string,
  clientMsgId: string,
): Promise<MessageRow | undefined> {
  const [row] = await rowsOf<MessageRow>(
    db,
    `SELECT ${MESSAGE_COLUMNS} FROM messages m LEFT JOIN users u ON u.id = m.sender_id
      WHERE m.conversation_id = $1 AND m.sender_id = $2 AND m.client_msg_id = $3`,
    [id, senderId, clientMsgId],
  );
  return row;
}

/** Up to `limit` messages after `after` (and after `joinedSeq`), oldest first. */
export function messagesAfter(
  db: EntityManager,
  id: string,
  joinedSeq: number,
  after: number,
  limit: number,
): Promise<MessageRow[]> {
  return rowsOf(
    db,
    `SELECT ${MESSAGE_COLUMNS} FROM messages m LEFT JOIN users u ON u.id = m.sender_id
      WHERE m.conversation_id = $1 AND m.seq > greatest($2::bigint, $3::bigint)
      ORDER BY m.seq LIMIT $4`,
    [id, joinedSeq, after, limit],
  );
}

/** Up to `limit` messages before `before` (the latest when null) and after `joinedSeq`, newest first. */
export function messagesBefore(
  db: EntityManager,
  id: string,
  joinedSeq: number,
  before: number | null,
  limit: number,
): Promise<MessageRow[]> {
  return rowsOf(
    db,
    `SELECT ${MESSAGE_COLUMNS} FROM messages m LEFT JOIN users u ON u.id = m.sender_id
      WHERE m.conversation_id = $1 AND m.seq > $2 AND ($3::bigint IS NULL OR m.seq < $3)
      ORDER BY m.seq DESC LIMIT $4`,
    [id, joinedSeq, before, limit],
  );
}

/**
 * Text messages of the user's conversations containing `q` (escaped for LIKE), newest first,
 * ignoring diacritics and case; never what was said before they joined.
 */
export function searchRows(
  db: EntityManager,
  tenantId: string,
  userId: string,
  q: string,
): Promise<SearchRow[]> {
  return rowsOf(
    db,
    `SELECT m.conversation_id, m.seq, m.body, m.created_at, u.name AS sender_name,
            c.kind, c.title, other.name AS other_name
       FROM messages m
       JOIN conversation_members cm
         ON cm.conversation_id = m.conversation_id AND cm.user_id = $2 AND cm.left_at IS NULL
       JOIN conversations c ON c.id = m.conversation_id
       LEFT JOIN users u ON u.id = m.sender_id
       LEFT JOIN LATERAL (
         SELECT ou.name FROM conversation_members o JOIN users ou ON ou.id = o.user_id
          WHERE c.kind = 'DIRECT' AND o.conversation_id = c.id AND o.user_id <> $2 LIMIT 1) other ON true
      WHERE m.tenant_id = $1 AND m.kind = 'TEXT' AND m.deleted_at IS NULL AND m.body IS NOT NULL
        AND m.seq > cm.joined_seq
        AND immutable_unaccent(lower(m.body)) LIKE '%' || immutable_unaccent(lower($3)) || '%'
      ORDER BY m.created_at DESC
      LIMIT 30`,
    [tenantId, userId, q],
  );
}

/** K3: a page of the GA's conversations with messages, by title or member name (a LIKE pattern). */
export function reviewRows(
  db: EntityManager,
  tenantId: string,
  search: string | null,
  page: { limit: number; offset: number },
): Promise<ReviewRow[]> {
  return rowsOf(
    db,
    `SELECT c.id, c.kind, c.title, c.last_seq, c.last_message_at, c.created_at,
            array(SELECT u.name FROM conversation_members x JOIN users u ON u.id = x.user_id
                   WHERE x.conversation_id = c.id AND x.left_at IS NULL ORDER BY u.name) AS member_names,
            count(*) OVER ()::int AS total
       FROM conversations c
      WHERE c.tenant_id = $1 AND c.last_seq > 0
        AND ($2::text IS NULL OR c.title ILIKE $2 OR EXISTS (
              SELECT 1 FROM conversation_members x JOIN users u ON u.id = x.user_id
               WHERE x.conversation_id = c.id AND u.name ILIKE $2))
      ORDER BY c.last_message_at DESC NULLS LAST
      LIMIT $3 OFFSET $4`,
    [tenantId, search, page.limit, page.offset],
  );
}
