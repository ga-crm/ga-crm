import type { EntityManager } from 'typeorm';
import type { Appearance, Grants } from '../../../common/rbac.js';
import type { TenantStatus } from '../../tenants/tenants.api.js';
import type { UserStatus } from '../../users/users.api.js';

/*
 * A named cross-reader (docs/kien-truc-backend.md, section 6.3, rule 3; CROSS_READERS in
 * backend/test/architecture/ownership.ts): the session-to-actor load runs on every request and
 * socket, so it reads `users`, `tenants`, `tenant_settings` and `platform_settings` in one
 * statement. Read-only. Nothing else may be added to this file.
 */

/** Everything an Actor is built from, read in one query (section 2.5 step 2). */
export interface ActorRow {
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
  tenant_status: TenantStatus | null;
  grants: Grants | null;
  security: { mfaForAll?: boolean } | null;
  /** The platform's switch; false when the Platform Admin stopped forcing MFA set-up. */
  mfa_enforced: boolean | null;
}

interface SessionActorRow extends ActorRow {
  session_id: string;
  expires_at: Date;
  absolute_expires_at: Date;
  mfa_pending: boolean;
}

const ACTOR_COLUMNS = `
  u.id, u.tenant_id, u.email, u.name, u.roles, u.agent_code, u.member_no, u.status, u.mfa_enabled, u.appearance,
  t.status AS tenant_status, ts.grants, ts.security,
  (SELECT mfa_enforced FROM platform_settings) AS mfa_enforced`;
const ACTOR_JOINS = `
  LEFT JOIN tenants t ON t.id = u.tenant_id
  LEFT JOIN tenant_settings ts ON ts.tenant_id = u.tenant_id`;

export async function findActorRow(
  db: EntityManager,
  userId: string,
): Promise<ActorRow | undefined> {
  const [row] = (await db.query(
    `SELECT ${ACTOR_COLUMNS} FROM users u ${ACTOR_JOINS} WHERE u.id = $1`,
    [userId],
  )) as ActorRow[];
  return row;
}

/** A live session and its account, in one query (session, user, tenant, settings). */
export async function findSession(
  db: EntityManager,
  tokenHash: string,
): Promise<SessionActorRow | undefined> {
  const [row] = (await db.query(
    `SELECT s.id AS session_id, s.expires_at, s.absolute_expires_at, s.mfa_pending, ${ACTOR_COLUMNS}
           FROM sessions s JOIN users u ON u.id = s.user_id ${ACTOR_JOINS}
          WHERE s.token_hash = $1 AND s.expires_at > now()`,
    [tokenHash],
  )) as SessionActorRow[];
  return row;
}
