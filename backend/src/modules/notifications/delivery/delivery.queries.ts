import type { EntityManager } from 'typeorm';
import { rowsOf } from '../../../core/persistence/sql.js';
import { Notification } from '../shared/notification.entities.js';
import type { NotificationType } from '../shared/notification.rules.js';

export async function insertNotifications(
  db: EntityManager,
  rows: {
    tenantId: string;
    userId: string;
    type: NotificationType;
    data: Record<string, string | number>;
    link: string;
  }[],
): Promise<void> {
  await db.getRepository(Notification).insert(rows);
}

/**
 * Adds to the person's unread notice with the same data but `count`, and moves it to the top of
 * the list. False when there is none, so the caller writes a new one. The lock makes two jobs for
 * the same person wait for each other, so they never write two notices of one kind.
 */
export async function addToUnread(
  db: EntityManager,
  row: {
    tenantId: string;
    userId: string;
    type: NotificationType;
    data: Record<string, string | number>;
  },
): Promise<boolean> {
  await db.query(
    `SELECT pg_advisory_xact_lock(hashtext('notice:' || $1::text || ':' || $2::text))`,
    [row.userId, row.type],
  );
  const updated = await rowsOf<{ id: string }>(
    db,
    `UPDATE notifications
        SET data = data || jsonb_build_object(
              'count', (data->>'count')::int + ($4::jsonb->>'count')::int),
            created_at = now()
      WHERE tenant_id = $1 AND user_id = $2 AND type = $3 AND read_at IS NULL
        AND data - 'count' = $4::jsonb - 'count'
      RETURNING id`,
    [row.tenantId, row.userId, row.type, JSON.stringify(row.data)],
  );
  return updated.length > 0;
}

/** The keys not used before, now taken; the primary key settles races between rounds. */
export function claimKeys(
  db: EntityManager,
  tenantId: string,
  keys: string[],
): Promise<{ key: string }[]> {
  return rowsOf<{ key: string }>(
    db,
    `INSERT INTO notice_keys (tenant_id, key)
       SELECT $1, unnest($2::text[])
     ON CONFLICT DO NOTHING RETURNING key`,
    [tenantId, keys],
  );
}
