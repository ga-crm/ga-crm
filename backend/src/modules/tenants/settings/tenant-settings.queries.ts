import type { EntityManager, QueryDeepPartialEntity } from 'typeorm';
import { TenantSettings } from '../shared/tenant.entities.js';

export function settingsOf(
  db: EntityManager,
  tenantId: string,
): Promise<TenantSettings | null> {
  return db.getRepository(TenantSettings).findOneBy({ tenantId });
}

/**
 * Section 5.2: writes only over the version the form was opened with, and raises it. Returns the
 * number of rows changed: 0 when someone saved in between.
 */
export async function writeSettings(
  db: EntityManager,
  tenantId: string,
  version: number,
  values: QueryDeepPartialEntity<TenantSettings>,
): Promise<number> {
  const written = await db
    .createQueryBuilder()
    .update(TenantSettings)
    .set({ ...values, version: () => 'version + 1' })
    .where('tenant_id = :tenantId AND version = :version', {
      tenantId,
      version,
    })
    .execute();
  return written.affected ?? 0;
}

/** ROLE-5: the settings row is the tenant's lock for "last GA_HEAD" checks. */
export async function lockSettings(
  db: EntityManager,
  tenantId: string,
): Promise<void> {
  await db.query(
    `SELECT 1 FROM tenant_settings WHERE tenant_id = $1 FOR UPDATE`,
    [tenantId],
  );
}
