import type { EntityManager } from 'typeorm';
import type { Grants } from '../../../common/rbac.js';
import { rowsOf } from '../../../core/persistence/sql.js';
import { TenantSettings } from '../shared/tenant.entities.js';

/**
 * PERM-2: adds one permission to one role in every GA below the step's version that does not
 * have it yet. Returns the GAs changed.
 */
export function grantStep(
  db: EntityManager,
  step: { version: number; permission: string; role: string },
): Promise<{ tenant_id: string }[]> {
  return rowsOf<{ tenant_id: string }>(
    db,
    `UPDATE tenant_settings
        SET grants = jsonb_set(grants, ARRAY[$3::text], coalesce(grants -> $3, '[]') || to_jsonb($2::text))
      WHERE permissions_version < $1 AND NOT coalesce(grants -> $3, '[]') ? $2
      RETURNING tenant_id`,
    [step.version, step.permission, step.role],
  );
}

/** PERM-2: every GA below the version is now at it. Returns the GAs changed. */
export function raisePermissionsVersion(
  db: EntityManager,
  version: number,
): Promise<{ tenant_id: string }[]> {
  return rowsOf<{ tenant_id: string }>(
    db,
    `UPDATE tenant_settings SET permissions_version = $1
      WHERE permissions_version < $1 RETURNING tenant_id`,
    [version],
  );
}

export async function writeGrants(
  db: EntityManager,
  tenantId: string,
  grants: Grants,
): Promise<void> {
  await db.getRepository(TenantSettings).update({ tenantId }, { grants });
}
