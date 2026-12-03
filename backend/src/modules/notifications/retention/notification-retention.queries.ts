import type { EntityManager } from 'typeorm';
import { rowsOf } from '../../../core/persistence/sql.js';

/**
 * Section 4.4: deletes up to `limit` notifications made before `before`, in every GA (the platform
 * connection), oldest first through notifications_created_idx. Returns how many went.
 */
export async function deleteNotificationsBefore(
  db: EntityManager,
  before: Date,
  limit: number,
): Promise<number> {
  const rows = await rowsOf<{ id: string }>(
    db,
    `DELETE FROM notifications
      WHERE id IN (
        SELECT id FROM notifications
         WHERE created_at < $1
         ORDER BY created_at
         LIMIT $2
      )
      RETURNING id`,
    [before, limit],
  );
  return rows.length;
}

/** Deletes up to `limit` de-duplication keys taken before `before`, in every GA. */
export async function deleteNoticeKeysBefore(
  db: EntityManager,
  before: Date,
  limit: number,
): Promise<number> {
  const rows = await rowsOf<{ key: string }>(
    db,
    `DELETE FROM notice_keys
      WHERE (tenant_id, key) IN (
        SELECT tenant_id, key FROM notice_keys
         WHERE created_at < $1
         ORDER BY created_at
         LIMIT $2
      )
      RETURNING key`,
    [before, limit],
  );
  return rows.length;
}
