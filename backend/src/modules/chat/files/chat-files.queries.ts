import type { EntityManager } from 'typeorm';
import { rowsOf } from '../../../core/persistence/sql.js';

/** A stored file and the reader's place in its conversation (null when not a current member). */
export interface FileAccessRow {
  id: string;
  name: string;
  size: number;
  content_type: string;
  kind: 'IMAGE' | 'FILE';
  storage_key: string;
  uploader_id: string;
  message_seq: string | null;
  joined_seq: string | null;
}

export async function isCurrentMember(
  db: EntityManager,
  conversationId: string,
  userId: string,
): Promise<boolean> {
  const [member] = await rowsOf(
    db,
    `SELECT 1 FROM conversation_members WHERE conversation_id = $1 AND user_id = $2 AND left_at IS NULL`,
    [conversationId, userId],
  );
  return !!member;
}

/** Section 5.2: bytes of chat files the GA keeps. */
export async function storageUsed(
  db: EntityManager,
  tenantId: string,
): Promise<number> {
  const [{ used }] = await rowsOf<{ used: string }>(
    db,
    `SELECT coalesce(sum(size), 0) AS used FROM chat_files WHERE tenant_id = $1`,
    [tenantId],
  );
  return Number(used);
}

export async function insertFile(
  db: EntityManager,
  tenantId: string,
  file: {
    id: string;
    conversationId: string;
    uploaderId: string;
    key: string;
    name: string;
    contentType: string;
    size: number;
    kind: 'IMAGE' | 'FILE';
  },
): Promise<void> {
  await db.query(
    `INSERT INTO chat_files (id, tenant_id, conversation_id, uploader_id, storage_key, name, content_type, size, kind)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
    [
      file.id,
      tenantId,
      file.conversationId,
      file.uploaderId,
      file.key,
      file.name,
      file.contentType,
      file.size,
      file.kind,
    ],
  );
}

export async function fileForReader(
  db: EntityManager,
  fileId: string,
  userId: string,
): Promise<FileAccessRow | undefined> {
  const [row] = await rowsOf<FileAccessRow>(
    db,
    `SELECT f.id, f.name, f.size, f.content_type, f.kind, f.storage_key, f.uploader_id, f.message_seq,
            cm.joined_seq
       FROM chat_files f
       LEFT JOIN conversation_members cm
         ON cm.conversation_id = f.conversation_id AND cm.user_id = $2 AND cm.left_at IS NULL
      WHERE f.id = $1`,
    [fileId, userId],
  );
  return row;
}

/** Deletes the GA's uploads never sent and created before `before`; returns their storage keys. */
export async function deleteUnsent(
  db: EntityManager,
  tenantId: string,
  before: Date,
): Promise<string[]> {
  return (
    await rowsOf<{ storage_key: string }>(
      db,
      `DELETE FROM chat_files WHERE tenant_id = $1 AND message_seq IS NULL AND created_at < $2
       RETURNING storage_key`,
      [tenantId, before],
    )
  ).map((row) => row.storage_key);
}
