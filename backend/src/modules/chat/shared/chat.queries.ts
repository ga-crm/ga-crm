import type { EntityManager } from 'typeorm';
import { rowsOf } from '../../../core/persistence/sql.js';
import type { Membership, MessageRow, NewMessage } from './chat.types.js';

/** The user's membership of a conversation, if they are a current member. */
export async function membershipRow(
  db: EntityManager,
  id: string,
  userId: string,
): Promise<Membership | undefined> {
  const [row] = await rowsOf<Membership>(
    db,
    `SELECT cm.conversation_id, c.kind, c.title, c.last_seq, cm.role, cm.joined_seq, cm.last_read_seq
       FROM conversation_members cm JOIN conversations c ON c.id = cm.conversation_id
      WHERE cm.conversation_id = $1 AND cm.user_id = $2 AND cm.left_at IS NULL`,
    [id, userId],
  );
  return row;
}

/** Ids of the current members (for typing indicators). */
export async function currentMemberIds(
  db: EntityManager,
  id: string,
): Promise<string[]> {
  return (
    await rowsOf<{ user_id: string }>(
      db,
      `SELECT user_id FROM conversation_members WHERE conversation_id = $1 AND left_at IS NULL`,
      [id],
    )
  ).map((row) => row.user_id);
}

/**
 * Takes the next number of the conversation. The row stays locked until commit, so one
 * conversation's messages are numbered without gaps.
 */
export async function takeNextSeq(
  db: EntityManager,
  id: string,
): Promise<string> {
  const [{ last_seq: seq }] = await rowsOf<{ last_seq: string }>(
    db,
    `UPDATE conversations SET last_seq = last_seq + 1, last_message_at = now(), updated_at = now()
      WHERE id = $1 RETURNING last_seq`,
    [id],
  );
  return seq;
}

export async function insertMessage(
  db: EntityManager,
  tenantId: string,
  id: string,
  seq: string,
  input: NewMessage,
): Promise<Omit<MessageRow, 'sender_name'>> {
  const [row] = await rowsOf<Omit<MessageRow, 'sender_name'>>(
    db,
    `INSERT INTO messages (tenant_id, conversation_id, seq, sender_id, kind, body, data, mentions, client_msg_id)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
     RETURNING conversation_id, seq, id, sender_id, kind, body, data, mentions, edited_at, deleted_at, created_at`,
    [
      tenantId,
      id,
      seq,
      input.senderId,
      input.kind,
      input.body,
      input.data ?? {},
      input.mentions ?? [],
      input.clientMsgId ?? null,
    ],
  );
  return row;
}

/** Marks the conversation changed (a message edited or recalled). */
export async function touchConversation(
  db: EntityManager,
  id: string,
): Promise<void> {
  await db.query(`UPDATE conversations SET updated_at = now() WHERE id = $1`, [
    id,
  ]);
}
