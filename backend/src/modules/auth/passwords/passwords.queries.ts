import type { EntityManager } from 'typeorm';
import type { Scope } from '../../../common/rbac.js';
import { rowsOf } from '../../../core/persistence/sql.js';
import { PasswordReset } from '../shared/auth.entities.js';

/** USER-16: the account a live reset link is for. */
export async function livePasswordResetUser(
  db: EntityManager,
  tokenHash: string,
): Promise<string | undefined> {
  const [reset] = (await rowsOf(
    db,
    `SELECT r.user_id FROM password_resets r
          WHERE r.token_hash = $1 AND r.expires_at > now()`,
    [tokenHash],
  )) as { user_id: string }[];
  return reset?.user_id;
}

/** USER-16: single use, so reading the link spends it. */
export async function consumePasswordReset(
  db: EntityManager,
  tokenHash: string,
): Promise<{ tenant_id: string; user_id: string } | undefined> {
  const [reset] = (await rowsOf(
    db,
    `DELETE FROM password_resets WHERE token_hash = $1 AND expires_at > now()
         RETURNING tenant_id, user_id`,
    [tokenHash],
  )) as { tenant_id: string; user_id: string }[];
  return reset;
}

export async function deletePasswordResetsOfUser(
  db: EntityManager,
  userId: string,
): Promise<void> {
  await db.query(`DELETE FROM password_resets WHERE user_id = $1`, [userId]);
}

/** USER-16, for the users module: links made by an administrator. */
export async function deletePasswordResets(
  db: EntityManager,
  scope: Scope,
  userId: string,
): Promise<void> {
  await db
    .getRepository(PasswordReset)
    .delete({ tenantId: scope.tenantId, userId });
}

export async function insertPasswordReset(
  db: EntityManager,
  reset: {
    tenantId: string;
    userId: string;
    tokenHash: string;
    expiresAt: Date;
    createdBy: string;
  },
): Promise<void> {
  await db.getRepository(PasswordReset).insert(reset);
}
