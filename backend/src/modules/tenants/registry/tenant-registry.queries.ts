import type { EntityManager } from 'typeorm';
import { escapeLike } from '../../../common/pagination.js';
import type { Grants } from '../../../common/rbac.js';
import {
  DEFAULT_LEAD_RULES,
  DEFAULT_NOTIFICATIONS,
  Tenant,
  TenantSettings,
  TenantStatus,
} from '../shared/tenant.entities.js';
import type { TenantLimits } from '../plan-limits/plan-limits.rules.js';

export function tenantById(
  db: EntityManager,
  id: string,
): Promise<Tenant | null> {
  return db.getRepository(Tenant).findOneBy({ id });
}

/** TENANT-4: a page of GAs, newest first, by status and by code or name. */
export function tenantPage(
  db: EntityManager,
  query: { page: number; pageSize: number; q?: string; status?: TenantStatus },
): Promise<[Tenant[], number]> {
  const builder = db.getRepository(Tenant).createQueryBuilder('tenant');
  if (query.status)
    builder.andWhere('tenant.status = :status', { status: query.status });
  if (query.q)
    builder.andWhere(
      '(tenant.gaCode ILIKE :pattern OR tenant.name ILIKE :pattern)',
      { pattern: `%${escapeLike(query.q)}%` },
    );
  return builder
    .orderBy('tenant.createdAt', 'DESC')
    .addOrderBy('tenant.id', 'DESC')
    .skip((query.page - 1) * query.pageSize)
    .take(query.pageSize)
    .getManyAndCount();
}

export function activeTenants(db: EntityManager): Promise<Tenant[]> {
  return db
    .getRepository(Tenant)
    .find({ select: { id: true }, where: { status: TenantStatus.Active } });
}

/** PERM-2: the tenant row and its settings row with the default grants and rules. */
export async function insertTenant(
  db: EntityManager,
  input: { gaCode: string; name: string },
  grants: { permissionsVersion: number; grants: Grants },
): Promise<Tenant> {
  const tenant = await db
    .getRepository(Tenant)
    .save(db.getRepository(Tenant).create(input));
  await db.getRepository(TenantSettings).insert({
    tenantId: tenant.id,
    permissionsVersion: grants.permissionsVersion,
    grants: grants.grants,
    leadRules: { ...DEFAULT_LEAD_RULES },
    notifications: structuredClone(DEFAULT_NOTIFICATIONS),
  });
  return tenant;
}

/** The number of rows changed: 0 when the tenant does not exist. */
export async function updateTenant(
  db: EntityManager,
  id: string,
  patch: Partial<Pick<Tenant, 'name' | 'status' | 'plan'>> &
    Partial<TenantLimits>,
): Promise<number> {
  const result = await db.getRepository(Tenant).update({ id }, patch);
  return result.affected ?? 0;
}
