import type { EntityManager } from 'typeorm';
import type { Grants } from '../../../common/rbac.js';
import { rowsOf } from '../../../core/persistence/sql.js';
import type { TenantStatus } from './tenant.entities.js';

/*
 * The look-ups other modules make on `tenants` and `tenant_settings` (docs/kien-truc-backend.md,
 * section 6.3, rule 2), exported through tenants.api.ts. Each takes the caller's `db`.
 */

/** GAs whose background rounds run (chat notices, activity copies). */
export function activeTenantIds(db: EntityManager): Promise<{ id: string }[]> {
  return rowsOf(db, `SELECT id FROM tenants WHERE status = 'active'`);
}

/** Section 2.5 step 2: what an Actor takes from its GA. */
export interface ActorTenant {
  status: TenantStatus;
  grants: Grants | null;
  security: { mfaForAll?: boolean } | null;
}

/** The GA's status, grants and security settings, for building an Actor (TENANT-3, USER-16). */
export async function actorTenant(
  db: EntityManager,
  tenantId: string,
): Promise<ActorTenant | undefined> {
  const [row] = await rowsOf<ActorTenant>(
    db,
    `SELECT t.status, ts.grants, ts.security
       FROM tenants t LEFT JOIN tenant_settings ts ON ts.tenant_id = t.id
      WHERE t.id = $1`,
    [tenantId],
  );
  return row;
}

/** Section 17.9: the GA behind a public form: whether it is active, and the name its page shows. */
export async function publicFormTenant(
  db: EntityManager,
  tenantId: string,
): Promise<{ status: string; name: string } | undefined> {
  const [tenant] = await rowsOf<{ status: string; name: string }>(
    db,
    `SELECT t.status, coalesce(nullif(s.profile ->> 'displayName', ''), t.name) AS name
           FROM tenants t LEFT JOIN tenant_settings s ON s.tenant_id = t.id
          WHERE t.id = $1`,
    [tenantId],
  );
  return tenant;
}
