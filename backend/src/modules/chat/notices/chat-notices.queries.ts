import type { EntityManager } from 'typeorm';
import { rowsOf } from '../../../core/persistence/sql.js';

/** A member who has unread messages of a conversation they have not been told about. */
export interface DueNotice {
  conversation_id: string;
  user_id: string;
  kind: 'DIRECT' | 'GROUP';
  last_seq: string;
  from_seq: string;
  other_id: string | null;
}

/**
 * Active members (the published `users.status`, section 6.3) of conversations they have not
 * muted, whose first message they have not been told about was sent at or before `sentBy`.
 */
export function dueNotices(
  db: EntityManager,
  tenantId: string,
  sentBy: Date,
): Promise<DueNotice[]> {
  return rowsOf(
    db,
    `SELECT cm.conversation_id, cm.user_id, c.kind, c.last_seq,
            greatest(cm.last_read_seq, cm.joined_seq, cm.notified_seq) AS from_seq,
            (SELECT o.user_id FROM conversation_members o
              WHERE c.kind = 'DIRECT' AND o.conversation_id = c.id AND o.user_id <> cm.user_id LIMIT 1) AS other_id
       FROM conversation_members cm
       JOIN conversations c ON c.id = cm.conversation_id
       JOIN users u ON u.id = cm.user_id AND u.status = 'ACTIVE'
      WHERE cm.tenant_id = $1 AND cm.left_at IS NULL AND NOT cm.muted
        AND c.last_seq > greatest(cm.last_read_seq, cm.joined_seq, cm.notified_seq)
        -- The first message they have not been told about has waited 5 minutes
        AND EXISTS (SELECT 1 FROM messages m
                     WHERE m.conversation_id = c.id
                       AND m.seq = greatest(cm.last_read_seq, cm.joined_seq, cm.notified_seq) + 1
                       AND m.created_at <= $2)`,
    [tenantId, sentBy],
  );
}

/** The member has been told about messages up to `seq`. */
export async function markNotified(
  db: EntityManager,
  conversationId: string,
  userId: string,
  seq: string,
): Promise<void> {
  await db.query(
    `UPDATE conversation_members SET notified_seq = $3 WHERE conversation_id = $1 AND user_id = $2`,
    [conversationId, userId, seq],
  );
}
