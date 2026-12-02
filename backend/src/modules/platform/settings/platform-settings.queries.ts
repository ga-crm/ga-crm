import type { EntityManager } from 'typeorm';
import { rowsOf } from '../../../core/persistence/sql.js';

/** USER-16: the one row of platform-wide switches; `lock` holds it until the transaction ends. */
export async function platformSettingsRow(
  db: EntityManager,
  lock = false,
): Promise<{ mfa_enforced: boolean }> {
  const [row] = await rowsOf<{ mfa_enforced: boolean }>(
    db,
    lock
      ? `SELECT mfa_enforced FROM platform_settings FOR UPDATE`
      : `SELECT mfa_enforced FROM platform_settings`,
  );
  return row;
}

export async function writePlatformSettings(
  db: EntityManager,
  mfaEnforced: boolean,
  actorId: string,
): Promise<void> {
  await db.query(
    `UPDATE platform_settings SET mfa_enforced = $1, updated_at = now(), updated_by = $2`,
    [mfaEnforced, actorId],
  );
}
