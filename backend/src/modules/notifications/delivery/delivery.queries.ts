import type { EntityManager } from 'typeorm';
import { rowsOf } from '../../../core/persistence/sql.js';
import { Notification } from '../shared/notification.entities.js';
import { NOTICE_RECORDS_MAX } from '../shared/notification.rules.js';
import type {
  NoticeData,
  NotificationType,
} from '../shared/notification.rules.js';

export async function insertNotifications(
  db: EntityManager,
  rows: {
    tenantId: string;
    userId: string;
    type: NotificationType;
    data: NoticeData;
    link: string;
  }[],
): Promise<void> {
  await db.getRepository(Notification).insert(rows);
}

/**
 * Adds to the person's unread notice with the same data but `count` and `ids`, and moves it to the
 * top of the list. Decided 16/12/2026: the new `ids` go first and each id is kept once, up to
 * NOTICE_RECORDS_MAX. False when there is none, so the caller writes a new one. The lock makes two jobs for
 * the same person wait for each other, so they never write two notices of one kind.
 */
export async function addToUnread(
  db: EntityManager,
  row: {
    tenantId: string;
    userId: string;
    type: NotificationType;
    data: NoticeData;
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
              'count', (data->>'count')::int + ($4::jsonb->>'count')::int)
              || CASE WHEN $4::jsonb ? 'ids' THEN jsonb_build_object('ids', (
                   SELECT coalesce(jsonb_agg(kept.id ORDER BY kept.first), '[]'::jsonb)
                     FROM (SELECT e.id, min(e.n) AS first
                             FROM jsonb_array_elements_text(
                                    ($4::jsonb->'ids') || coalesce(data->'ids', '[]'::jsonb))
                                  WITH ORDINALITY AS e (id, n)
                            GROUP BY e.id ORDER BY first LIMIT $5) AS kept))
                 ELSE '{}'::jsonb END,
            created_at = now()
      WHERE tenant_id = $1 AND user_id = $2 AND type = $3 AND read_at IS NULL
        AND data - 'count' - 'ids' = $4::jsonb - 'count' - 'ids'
      RETURNING id`,
    [
      row.tenantId,
      row.userId,
      row.type,
      JSON.stringify(row.data),
      NOTICE_RECORDS_MAX,
    ],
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
