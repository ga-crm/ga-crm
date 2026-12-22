import type { EntityManager } from 'typeorm';
import { rowsOf } from '../../../core/persistence/sql.js';
import type { TaggedCustomer } from '../shared/chat-customers.rules.js';

/** K8: files uploaded to this conversation by the sender and not sent yet, among `fileIds`. */
export function unsentFiles(
  db: EntityManager,
  id: string,
  uploaderId: string,
  fileIds: string[],
): Promise<
  {
    id: string;
    name: string;
    size: number;
    content_type: string;
    kind: string;
  }[]
> {
  return rowsOf(
    db,
    `SELECT id, name, size, content_type, kind FROM chat_files
      WHERE id = ANY($1::uuid[]) AND conversation_id = $2 AND uploader_id = $3 AND message_seq IS NULL`,
    [fileIds, id, uploaderId],
  );
}

/** The files now go with message `seq`. */
export async function attachFiles(
  db: EntityManager,
  fileIds: string[],
  seq: number,
): Promise<void> {
  await db.query(
    `UPDATE chat_files SET message_seq = $2 WHERE id = ANY($1::uuid[])`,
    [fileIds, seq],
  );
}

/** Your own message counts as read. */
export async function readOwnMessage(
  db: EntityManager,
  id: string,
  userId: string,
  seq: number,
): Promise<void> {
  await db.query(
    `UPDATE conversation_members SET last_read_seq = $3 WHERE conversation_id = $1 AND user_id = $2`,
    [id, userId, seq],
  );
}

export interface OwnMessageRow {
  created_at: Date;
  sticker: string | null;
  customers: TaggedCustomer[];
}

/** A text message of `userId` that is not recalled, if any. */
export async function ownMessageRow(
  db: EntityManager,
  id: string,
  seq: number,
  userId: string,
): Promise<OwnMessageRow | undefined> {
  const [row] = await rowsOf<OwnMessageRow>(
    db,
    `SELECT created_at, data->>'sticker' AS sticker,
            coalesce(data->'customers', '[]'::jsonb) AS customers
       FROM messages
      WHERE conversation_id = $1 AND seq = $2 AND sender_id = $3 AND kind = 'TEXT' AND deleted_at IS NULL`,
    [id, seq, userId],
  );
  return row;
}

export async function editBody(
  db: EntityManager,
  id: string,
  seq: number,
  body: string,
  customers: readonly TaggedCustomer[],
): Promise<void> {
  await db.query(
    `UPDATE messages
        SET body = $3, edited_at = now(),
            data = (data - 'customers') || $4::jsonb
      WHERE conversation_id = $1 AND seq = $2`,
    [id, seq, body, JSON.stringify(customers.length ? { customers } : {})],
  );
}

/** Wipes a recalled message's text, mentions, tagged customers and files. */
export async function wipeMessage(
  db: EntityManager,
  id: string,
  seq: number,
): Promise<void> {
  await db.query(
    `UPDATE messages SET body = NULL, mentions = '{}', data = data - 'files' - 'sticker' - 'customers', deleted_at = now()
      WHERE conversation_id = $1 AND seq = $2`,
    [id, seq],
  );
}

/** PDP: deletes the files of a message; returns their storage keys. */
export async function deleteMessageFiles(
  db: EntityManager,
  id: string,
  seq: number,
): Promise<string[]> {
  return (
    await rowsOf<{ storage_key: string }>(
      db,
      `DELETE FROM chat_files WHERE conversation_id = $1 AND message_seq = $2 RETURNING storage_key`,
      [id, seq],
    )
  ).map((row) => row.storage_key);
}

/**
 * Moves the user's read mark to `seq`, never back and never past the last message. Returns the
 * new mark, or undefined when it did not move.
 */
export async function advanceReadMark(
  db: EntityManager,
  id: string,
  userId: string,
  seq: number,
): Promise<{ last_read_seq: string } | undefined> {
  const [row] = await rowsOf<{ last_read_seq: string }>(
    db,
    `UPDATE conversation_members cm
        SET last_read_seq = least($3, c.last_seq)
       FROM conversations c
      WHERE c.id = cm.conversation_id AND cm.conversation_id = $1 AND cm.user_id = $2
        AND cm.last_read_seq < least($3, c.last_seq)
     RETURNING cm.last_read_seq`,
    [id, userId, seq],
  );
  return row;
}
