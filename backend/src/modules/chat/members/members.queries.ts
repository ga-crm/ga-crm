import type { EntityManager } from 'typeorm';

/**
 * Adds people to a group, or brings back people who left: they join at the conversation's last
 * message, so they see the history from now on only.
 */
export async function addOrRejoin(
  db: EntityManager,
  tenantId: string,
  id: string,
  userIds: string[],
): Promise<void> {
  await db.query(
    `INSERT INTO conversation_members (tenant_id, conversation_id, user_id, role, joined_seq)
     SELECT $1, $2, member, 'MEMBER', (SELECT last_seq FROM conversations WHERE id = $2)
       FROM unnest($3::uuid[]) AS member
     ON CONFLICT (conversation_id, user_id) DO UPDATE
       SET left_at = NULL, role = 'MEMBER', joined_seq = EXCLUDED.joined_seq,
           last_read_seq = EXCLUDED.joined_seq, joined_at = now(), muted = false, pinned_at = NULL,
           cleared_seq = NULL`,
    [tenantId, id, userIds],
  );
}

export async function markLeft(
  db: EntityManager,
  id: string,
  userId: string,
): Promise<void> {
  await db.query(
    `UPDATE conversation_members SET left_at = now(), pinned_at = NULL
      WHERE conversation_id = $1 AND user_id = $2`,
    [id, userId],
  );
}

export async function makeOwner(
  db: EntityManager,
  id: string,
  userId: string,
): Promise<void> {
  await db.query(
    `UPDATE conversation_members SET role = 'OWNER' WHERE conversation_id = $1 AND user_id = $2`,
    [id, userId],
  );
}

export async function setMemberRole(
  db: EntityManager,
  id: string,
  userId: string,
  role: 'ADMIN' | 'MEMBER',
): Promise<void> {
  await db.query(
    `UPDATE conversation_members SET role = $3 WHERE conversation_id = $1 AND user_id = $2`,
    [id, userId, role],
  );
}
