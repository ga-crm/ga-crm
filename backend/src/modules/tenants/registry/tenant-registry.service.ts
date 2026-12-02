import { Injectable } from '@nestjs/common';
import type { EntityManager } from 'typeorm';
import { notFound } from '../../../common/errors.js';
import type { Scope } from '../../../common/rbac.js';
import { PlatformDb } from '../../../core/tenancy/platform-db.js';
import { TenantDb } from '../../../core/tenancy/tenant-db.js';
import { DEFAULT_GRANTS } from '../../access/access.api.js';
import type { TenantLimits } from '../plan-limits/plan-limits.rules.js';
import { PERMISSIONS_VERSION } from '../shared/permission-steps.constants.js';
import { Tenant, TenantStatus } from '../shared/tenant.entities.js';
import {
  activeTenants,
  insertTenant,
  tenantById,
  tenantPage,
  updateTenant,
} from './tenant-registry.queries.js';

/** TENANT-1..TENANT-4: the GAs themselves, as their own users and the platform console see them. */
@Injectable()
export class TenantRegistryService {
  constructor(
    private readonly tenantDb: TenantDb,
    private readonly platformDb: PlatformDb,
  ) {}

  /** The tenant of a scope, from inside it (row-level security shows a tenant only itself). */
  getById(scope: Scope, db?: EntityManager): Promise<Tenant> {
    return this.tenantDb.run(
      scope,
      async (tx) => {
        const tenant = await tenantById(tx, scope.tenantId);
        if (!tenant) throw notFound();
        return tenant;
      },
      db,
    );
  }

  /** TEN-6: any tenant, for the platform console. */
  findForPlatform(id: string, db?: EntityManager): Promise<Tenant | null> {
    return this.platformDb.run(
      'platform-console',
      (tx) => tenantById(tx, id),
      db,
    );
  }

  async getForPlatform(id: string, db?: EntityManager): Promise<Tenant> {
    const tenant = await this.findForPlatform(id, db);
    if (!tenant) throw notFound();
    return tenant;
  }

  /** TASK-7: the GAs the reminder rounds visit. */
  async activeIds(): Promise<string[]> {
    const tenants = await this.platformDb.run('scheduler', (db) =>
      activeTenants(db),
    );
    return tenants.map((tenant) => tenant.id);
  }

  /** TENANT-4 */
  list(query: {
    page: number;
    pageSize: number;
    q?: string;
    status?: TenantStatus;
  }): Promise<{ items: Tenant[]; total: number }> {
    return this.platformDb.run('platform-console', async (db) => {
      const [items, total] = await tenantPage(db, query);
      return { items, total };
    });
  }

  /**
   * PERM-2: a new tenant starts with the default grants. Runs in the platform's transaction.
   * DEFAULT_GRANTS already hold every step, so the version is the latest: otherwise the next
   * start would grant again what the GA head has since removed.
   */
  create(
    input: { gaCode: string; name: string },
    db: EntityManager,
  ): Promise<Tenant> {
    return insertTenant(db, input, {
      permissionsVersion: PERMISSIONS_VERSION,
      grants: structuredClone(DEFAULT_GRANTS),
    });
  }

  async update(
    id: string,
    patch: {
      name?: string;
      status?: TenantStatus;
      plan?: string;
      limits?: TenantLimits;
    },
    db: EntityManager,
  ): Promise<void> {
    const { limits, ...rest } = patch;
    if (!(await updateTenant(db, id, { ...rest, ...limits }))) throw notFound();
  }
}
