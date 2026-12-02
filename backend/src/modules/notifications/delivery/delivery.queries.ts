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
