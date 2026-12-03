import type { EntityManager } from 'typeorm';
import { rowsOf } from '../../../core/persistence/sql.js';

/** TASK-6: the person's one feed token, by its hash; a new one replaces the old. */
export async function saveCalendarToken(
  db: EntityManager,
  tenantId: string,
  userId: string,
  tokenHash: string,
): Promise<void> {
  await db.query(
    `INSERT INTO calendar_tokens (tenant_id, user_id, token_hash, created_at)
         VALUES ($1, $2, $3, now())
         ON CONFLICT (tenant_id, user_id)
           DO UPDATE SET token_hash = EXCLUDED.token_hash, created_at = EXCLUDED.created_at`,
    [tenantId, userId, tokenHash],
  );
}

/**
 * TASK-6 + TENANT-3: whose feed a token hash opens, when their GA is active. Runs on the platform
 * connection: the token is the only key (TEN-6).
 */
export async function calendarTokenOwner(
  db: EntityManager,
  tokenHash: string,
): Promise<{ tenantId: string; userId: string } | undefined> {
  const [found] = await rowsOf<{ tenantId: string; userId: string }>(
    db,
    `SELECT c.tenant_id AS "tenantId", c.user_id AS "userId" FROM calendar_tokens c
           JOIN tenants t ON t.id = c.tenant_id
          WHERE c.token_hash = $1 AND t.status = 'active'`,
    [tokenHash],
  );
  return found;
}
