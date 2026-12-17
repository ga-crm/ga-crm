import type { EntityManager } from 'typeorm';
import { rowsOf } from '../../../core/persistence/sql.js';

/** Unread messages of the user's conversations that are not muted. */
export async function unreadCount(
  db: EntityManager,
  tenantId: string,
  userId: string,
): Promise<number> {
  const [row] = await rowsOf<{ unread: number }>(
    db,
    `SELECT coalesce(sum(greatest(0, c.last_seq - greatest(cm.last_read_seq, cm.joined_seq))), 0)::int AS unread
       FROM conversation_members cm JOIN conversations c ON c.id = cm.conversation_id
      WHERE cm.tenant_id = $1 AND cm.user_id = $2 AND cm.left_at IS NULL AND NOT cm.muted`,
    [tenantId, userId],
  );
  return row.unread;
}

/** Creates the one-to-one conversation of a pair; undefined when it already exists. */
export async function insertDirect(
  db: EntityManager,
  tenantId: string,
  key: string,
  createdBy: string,
): Promise<{ id: string } | undefined> {
  const [created] = await rowsOf<{ id: string }>(
    db,
    `INSERT INTO conversations (tenant_id, kind, direct_key, created_by)
     VALUES ($1, 'DIRECT', $2, $3)
     ON CONFLICT (tenant_id, direct_key) WHERE direct_key IS NOT NULL DO NOTHING
     RETURNING id`,
    [tenantId, key, createdBy],
  );
  return created;
}

export async function directByKey(
  db: EntityManager,
  tenantId: string,
  key: string,
): Promise<{ id: string }> {
  const [existing] = await rowsOf<{ id: string }>(
    db,
    `SELECT id FROM conversations WHERE tenant_id = $1 AND direct_key = $2`,
    [tenantId, key],
  );
  return existing;
}

export async function insertPair(
  db: EntityManager,
  tenantId: string,
  id: string,
  pair: [string, string],
): Promise<void> {
  await db.query(
    `INSERT INTO conversation_members (tenant_id, conversation_id, user_id, role)
     VALUES ($1, $2, $3, 'MEMBER'), ($1, $2, $4, 'MEMBER')`,
    [tenantId, id, pair[0], pair[1]],
  );
}

export async function insertGroup(
  db: EntityManager,
  tenantId: string,
  title: string,
  createdBy: string,
): Promise<{ id: string }> {
  const [conversation] = await rowsOf<{ id: string }>(
    db,
    `INSERT INTO conversations (tenant_id, kind, title, created_by)
     VALUES ($1, 'GROUP', $2, $3) RETURNING id`,
    [tenantId, title, createdBy],
  );
  return conversation;
}

/** The members of a new group; `ownerId` owns it. */
export async function insertGroupMembers(
  db: EntityManager,
  tenantId: string,
  id: string,
  ownerId: string,
  userIds: string[],
): Promise<void> {
  await db.query(
    `INSERT INTO conversation_members (tenant_id, conversation_id, user_id, role)
     SELECT $1, $2, member, CASE WHEN member = $3 THEN 'OWNER' ELSE 'MEMBER' END
       FROM unnest($4::uuid[]) AS member`,
    [tenantId, id, ownerId, userIds],
  );
}

export async function renameConversation(
  db: EntityManager,
  id: string,
  title: string,
): Promise<void> {
  await db.query(
    `UPDATE conversations SET title = $2, updated_at = now() WHERE id = $1`,
    [id, title],
  );
}

/** Mute and pin for one member; a null leaves the setting as it is. */
export async function savePrefs(
  db: EntityManager,
  id: string,
  userId: string,
  prefs: { muted: boolean | null; pinned: boolean | null },
): Promise<void> {
  await db.query(
    `UPDATE conversation_members
        SET muted = coalesce($3, muted),
            pinned_at = CASE WHEN $4::boolean IS NULL THEN pinned_at
                             WHEN $4 THEN coalesce(pinned_at, now()) ELSE NULL END
      WHERE conversation_id = $1 AND user_id = $2`,
    [id, userId, prefs.muted, prefs.pinned],
  );
}

/**
 * Decided 18/12/2026 (owner): deletes the conversation on one member's side. They no longer see the
 * messages up to now, nor their files, and it leaves their list until a newer message. Returns the
 * last message it hid.
 */
export async function clearForMember(
  db: EntityManager,
  id: string,
  userId: string,
): Promise<number> {
  const [row] = await rowsOf<{ cleared_seq: string }>(
    db,
    `UPDATE conversation_members cm
        SET joined_seq = greatest(cm.joined_seq, c.last_seq),
            last_read_seq = greatest(cm.last_read_seq, c.last_seq),
            cleared_seq = c.last_seq, pinned_at = NULL
       FROM conversations c
      WHERE c.id = cm.conversation_id AND cm.conversation_id = $1 AND cm.user_id = $2
      RETURNING cm.cleared_seq`,
    [id, userId],
  );
  return Number(row.cleared_seq);
}

/** Starting a conversation again shows it in the list, still without the deleted messages. */
export async function unhideForMember(
  db: EntityManager,
  id: string,
  userId: string,
): Promise<void> {
  await db.query(
    `UPDATE conversation_members SET cleared_seq = NULL
      WHERE conversation_id = $1 AND user_id = $2 AND cleared_seq IS NOT NULL`,
    [id, userId],
  );
}
