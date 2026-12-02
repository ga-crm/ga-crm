import type { EntityManager } from 'typeorm';
import { rowsOf } from '../../../core/persistence/sql.js';

/** The PostgreSQL copies of these days' bitmaps. */
export function storedDays(
  db: EntityManager,
  tenantId: string,
  days: string[],
): Promise<{ day: string; bits: Buffer }[]> {
  return rowsOf(
    db,
    `SELECT to_char(day, 'YYYY-MM-DD') AS day, bits FROM activity_days
      WHERE tenant_id = $1 AND day = ANY($2::date[])`,
    [tenantId, days],
  );
}

/** Writes one day's merged bitmap and its count. */
export async function saveDay(
  db: EntityManager,
  tenantId: string,
  day: { day: string; bits: Buffer; active: number },
): Promise<void> {
  await db.query(
    `INSERT INTO activity_days (tenant_id, day, bits, active)
     VALUES ($1, $2, $3, $4)
     ON CONFLICT (tenant_id, day)
     DO UPDATE SET bits = EXCLUDED.bits, active = EXCLUDED.active, updated_at = now()`,
    [tenantId, day.day, day.bits, day.active],
  );
}
