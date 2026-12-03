import type { EntityManager } from 'typeorm';
import { insertRows, updateRows } from '../../../core/persistence/upsert.js';
import { SuccessActivity } from '../shared/client.entities.js';

type Row = Record<string, unknown>;

/** Section 12.5: the stored activities with these Success activity ids. */
export function activitiesWithIds(
  db: EntityManager,
  tenantId: string,
  ids: readonly string[],
): Promise<SuccessActivity[]> {
  return db
    .getRepository(SuccessActivity)
    .createQueryBuilder('item')
    .where('item.tenantId = :tenantId AND item.activityId = ANY(:ids)', {
      tenantId,
      ids,
    })
    .getMany();
}

export function insertActivities(
  db: EntityManager,
  rows: readonly Row[],
): Promise<void> {
  return insertRows(db, SuccessActivity, rows);
}

/** Stored activities, by their Success activity id. */
export function updateActivities(
  db: EntityManager,
  tenantId: string,
  rows: readonly Row[],
): Promise<void> {
  return updateRows(db, SuccessActivity, tenantId, 'activityId', rows);
}
