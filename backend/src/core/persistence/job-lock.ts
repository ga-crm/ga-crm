import type { EntityManager } from 'typeorm';
import { rowsOf } from './sql.js';

/**
 * A lease on a named background job, so one instance runs it at a time: taken when free or
 * expired, renewed by its holder. False when another instance holds it. `db` is the platform
 * connection: `job_locks` has no tenant.
 */
export async function claimLease(
  db: EntityManager,
  lease: { name: string; owner: string; until: Date; now: Date },
): Promise<boolean> {
  const rows = await rowsOf<{ name: string }>(
    db,
    `INSERT INTO job_locks (name, owner, until) VALUES ($1, $2, $3)
     ON CONFLICT (name) DO UPDATE SET owner = EXCLUDED.owner, until = EXCLUDED.until
       WHERE job_locks.until <= $4 OR job_locks.owner = $2
     RETURNING name`,
    [lease.name, lease.owner, lease.until, lease.now],
  );
  return rows.length > 0;
}
