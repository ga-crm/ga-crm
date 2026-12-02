import type { EntityManager, Repository } from 'typeorm';
import type { Appearance, Scope } from '../../../common/rbac.js';
import { rowsOf } from '../../../core/persistence/sql.js';
import type { TenantStatus } from '../../tenants/tenants.api.js';
import { MFA_CLEARED } from './user.constants.js';
import { User, UserStatus } from './user.entities.js';

/*
 * The statements auth runs on an account (docs/kien-truc-backend.md, section 6.3): signing in,
 * the account an Actor is built from, one's own profile, passwords, the invitation, the account
 * switcher and the MFA columns. Auth reaches them through users.api.ts and passes its own `db`.
 */

/** The account part of what an Actor is built from (auth adds the GA and the platform's switch). */
export interface AccountRow {
  id: string;
  tenant_id: string | null;
  email: string;
  name: string;
  roles: string[];
  agent_code: string | null;
  member_no: number | null;
  status: UserStatus;
  mfa_enabled: boolean;
  appearance: Appearance | null;
}

const ACCOUNT_COLUMNS = `u.id, u.tenant_id, u.email, u.name, u.roles, u.agent_code, u.member_no, u.status,
  u.mfa_enabled, u.appearance`;

/** USER-16: the account signing in, with its password hash. */
export async function signInAccount(
  db: EntityManager,
  email: string,
): Promise<(AccountRow & { password_hash: string | null }) | undefined> {
  const [user] = (await db.query(
    `SELECT ${ACCOUNT_COLUMNS}, u.password_hash FROM users u WHERE u.email = $1`,
    [email],
  )) as (AccountRow & { password_hash: string | null })[];
  return user;
}

/**
 * Stamps the sign-in, only if the account is still in the state that was verified: a reset or
 * disable meanwhile wins. Waits for any transaction changing that row. False when nothing matched.
 */
export async function markSignedIn(
  db: EntityManager,
  user: { id: string; password_hash: string | null },
): Promise<boolean> {
  const current = await db
    .createQueryBuilder()
    .update('users')
    .set({ lastLoginAt: () => 'now()' })
    .where('id = :id AND status = :status AND password_hash = :hash', {
      id: user.id,
      status: UserStatus.Active,
      hash: user.password_hash,
    })
    .execute();
  return !!current.affected;
}

/** The signed-in person's own name and appearance. */
export async function updateOwnProfile(
  db: EntityManager,
  userId: string,
  fields: Parameters<Repository<User>['update']>[1],
): Promise<void> {
  await db.getRepository(User).update({ id: userId }, fields);
}

/** The account changing its own password, with the hash to check against. */
export async function ownPassword(
  db: EntityManager,
  userId: string,
): Promise<
  | {
      id: string;
      tenant_id: string | null;
      email: string;
      name: string;
      password_hash: string | null;
    }
  | undefined
> {
  const [user] = (await db.query(
    `SELECT id, tenant_id, email, name, password_hash FROM users WHERE id = $1`,
    [userId],
  )) as {
    id: string;
    tenant_id: string | null;
    email: string;
    name: string;
    password_hash: string | null;
  }[];
  return user;
}

/** A new password; cached sessions drop (auth_version). */
export async function setOwnPassword(
  db: EntityManager,
  userId: string,
  passwordHash: string,
): Promise<void> {
  await db.query(
    `UPDATE users SET password_hash = $2, auth_version = auth_version + 1 WHERE id = $1`,
    [userId, passwordHash],
  );
}

/** USER-16: the email of this account while it is active (whose password a reset link sets). */
export async function activeAccountEmail(
  db: EntityManager,
  userId: string,
): Promise<{ email: string } | undefined> {
  const [user] = (await db.query(
    `SELECT email FROM users WHERE id = $1 AND status = $2`,
    [userId, UserStatus.Active],
  )) as { email: string }[];
  return user;
}

/** The new password of an account that is still active. */
export async function setResetPassword(
  db: EntityManager,
  userId: string,
  passwordHash: string,
): Promise<{ email: string; name: string } | undefined> {
  const [updated] = (await rowsOf(
    db,
    `UPDATE users SET password_hash = $2, auth_version = auth_version + 1
          WHERE id = $1 AND status = $3 RETURNING email, name`,
    [userId, passwordHash, UserStatus.Active],
  )) as { email: string; name: string }[];
  return updated;
}

/** USER-4: who an invitation is for, and the name of their GA. */
export async function invitee(
  db: EntityManager,
  userId: string,
): Promise<
  { email: string; name: string; tenant_name: string | null } | undefined
> {
  const [invited] = (await db.query(
    `SELECT u.email, u.name, t.name AS tenant_name
           FROM users u LEFT JOIN tenants t ON t.id = u.tenant_id
          WHERE u.id = $1`,
    [userId],
  )) as { email: string; name: string; tenant_name: string | null }[];
  return invited;
}

/** USER-4: the invited account becomes active with its first password. */
export async function activateUser(
  db: EntityManager,
  userId: string,
  passwordHash: string,
): Promise<
  | { id: string; tenant_id: string | null; email: string; name: string }
  | undefined
> {
  const [activated] = (await rowsOf(
    db,
    `UPDATE users SET status = $2, password_hash = $3, last_login_at = now()
            WHERE id = $1 AND status = $4
            RETURNING id, tenant_id, email, name`,
    [userId, UserStatus.Active, passwordHash, UserStatus.Invited],
  )) as {
    id: string;
    tenant_id: string | null;
    email: string;
    name: string;
  }[];
  return activated;
}

export interface DevAccount {
  id: string;
  email: string;
  name: string;
  roles: string[];
  status: UserStatus;
  agentCode: string | null;
  tenantId: string | null;
  gaCode: string | null;
  gaName: string | null;
  tenantStatus: TenantStatus | null;
}

/** The account switcher: every account of every GA. */
export function devAccounts(db: EntityManager): Promise<DevAccount[]> {
  return rowsOf<DevAccount>(
    db,
    `SELECT u.id, u.email, u.name, u.roles, u.status, u.agent_code AS "agentCode",
                u.tenant_id AS "tenantId", t.ga_code AS "gaCode", t.name AS "gaName",
                t.status AS "tenantStatus"
           FROM users u LEFT JOIN tenants t ON t.id = u.tenant_id
          ORDER BY t.ga_code NULLS FIRST, u.name, u.email`,
  );
}

/** The account switcher signs in without a password. */
export async function stampSignIn(
  db: EntityManager,
  userId: string,
): Promise<void> {
  await db.query(`UPDATE users SET last_login_at = now() WHERE id = $1`, [
    userId,
  ]);
}

// USER-16: the MFA columns of an account

export interface MfaUser {
  id: string;
  tenantId: string | null;
  email: string;
  mfaEnabled: boolean;
  mfaSecret: string | null;
  mfaPendingSecret: string | null;
  mfaRecoveryCodes: string[] | null;
  mfaLastStep: number | null;
}

const MFA_SELECT = `SELECT id, tenant_id AS "tenantId", email, mfa_enabled AS "mfaEnabled",
  mfa_secret AS "mfaSecret", mfa_pending_secret AS "mfaPendingSecret",
  mfa_recovery_codes AS "mfaRecoveryCodes", mfa_last_step::int AS "mfaLastStep" FROM users`;

export async function findMfaUser(
  db: EntityManager,
  userId: string,
): Promise<MfaUser | undefined> {
  const [user] = (await db.query(`${MFA_SELECT} WHERE id = $1`, [
    userId,
  ])) as MfaUser[];
  return user;
}

/** TEN-3: another GA's user looks missing. */
export async function findMfaUserOfTenant(
  db: EntityManager,
  scope: Scope,
  userId: string,
): Promise<MfaUser | undefined> {
  const [user] = (await db.query(
    `${MFA_SELECT} WHERE id = $1 AND tenant_id = $2`,
    [userId, scope.tenantId],
  )) as MfaUser[];
  return user;
}

export async function setPendingSecret(
  db: EntityManager,
  userId: string,
  sealed: string,
): Promise<void> {
  await db.query(`UPDATE users SET mfa_pending_secret = $2 WHERE id = $1`, [
    userId,
    sealed,
  ]);
}

/** Two racing confirmations: only the first one turns MFA on. False for the second. */
export async function turnOnMfa(
  db: EntityManager,
  userId: string,
  sealed: string,
  step: number,
  recoveryHashes: string[],
): Promise<boolean> {
  const [row] = (await rowsOf(
    db,
    `UPDATE users SET mfa_enabled = true, mfa_enabled_at = now(), mfa_secret = $2,
           mfa_last_step = $3, mfa_recovery_codes = $4, mfa_pending_secret = NULL
         WHERE id = $1 AND NOT mfa_enabled RETURNING id`,
    [userId, sealed, step, recoveryHashes],
  )) as { id: string }[];
  return !!row;
}

/** Spends a code; the step guard makes a racing second use of the same step fail. */
export async function spendMfaCode(
  db: EntityManager,
  userId: string,
  used: { step?: number; recovery?: string },
): Promise<boolean> {
  const [row] = (await (used.step !== undefined
    ? rowsOf(
        db,
        `UPDATE users SET mfa_last_step = $2
            WHERE id = $1 AND coalesce(mfa_last_step, -1) < $2 RETURNING id`,
        [userId, used.step],
      )
    : rowsOf(
        db,
        `UPDATE users SET mfa_recovery_codes = array_remove(mfa_recovery_codes, $2)
            WHERE id = $1 AND $2 = ANY(mfa_recovery_codes) RETURNING id`,
        [userId, used.recovery],
      ))) as { id: string }[];
  return !!row;
}

export async function setRecoveryCodes(
  db: EntityManager,
  userId: string,
  recoveryHashes: string[],
): Promise<void> {
  await db.query(`UPDATE users SET mfa_recovery_codes = $2 WHERE id = $1`, [
    userId,
    recoveryHashes,
  ]);
}

/** USER-10 + USER-16: MFA off; cached sessions drop. */
export async function clearMfa(
  db: EntityManager,
  userId: string,
): Promise<void> {
  await db
    .createQueryBuilder()
    .update('users')
    .set({ ...MFA_CLEARED, authVersion: () => 'auth_version + 1' })
    .where('id = :id', { id: userId })
    .execute();
}
