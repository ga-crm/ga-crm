import { Injectable, Logger } from '@nestjs/common';
import type { OnModuleInit } from '@nestjs/common';
import { Permission } from '../../../common/rbac.js';
import type { Grants, Scope } from '../../../common/rbac.js';
import { PlatformDb } from '../../../core/tenancy/platform-db.js';
import { TenantDb } from '../../../core/tenancy/tenant-db.js';
import { RUNNER_ONLY_PERMISSIONS } from '../../access/access.api.js';
import { AuditAction, AuditService } from '../../audit/audit.api.js';
import {
  PERMISSION_STEPS,
  PERMISSIONS_VERSION,
} from '../shared/permission-steps.constants.js';
import { TenantSettingsService } from '../settings/tenant-settings.service.js';
import {
  grantStep,
  raisePermissionsVersion,
  writeGrants,
} from './tenant-permissions.queries.js';

/** Section 4.2 and PERM-2: the permission matrix of a GA. */
@Injectable()
export class TenantPermissionsService implements OnModuleInit {
  private readonly logger = new Logger(TenantPermissionsService.name);

  constructor(
    private readonly tenantDb: TenantDb,
    private readonly platformDb: PlatformDb,
    private readonly audit: AuditService,
    private readonly settings: TenantSettingsService,
  ) {}

  /**
   * Test 11 + PERM-2: permissions added after a GA was created reach their default roles once,
   * without undoing a GA's own choices afterwards (PERMISSION_STEPS).
   */
  async onModuleInit(): Promise<void> {
    // A start-up step over every GA, not a request, so it runs as the platform role
    const changed = await this.platformDb.run(
      'platform-console',
      async (db) => {
        // AUD-1: a grant made without a person is still a permission change of that GA
        const added = new Map<string, string[]>();
        for (const step of PERMISSION_STEPS)
          for (const role of step.roles) {
            const rows = await grantStep(db, {
              version: step.version,
              permission: step.permission,
              role,
            });
            for (const { tenant_id } of rows)
              added.set(tenant_id, [
                ...(added.get(tenant_id) ?? []),
                `${role}:${step.permission}`,
              ]);
          }
        const rows = await raisePermissionsVersion(db, PERMISSIONS_VERSION);
        for (const [tenantId, grants] of added)
          await this.audit.record(
            {
              tenantId,
              userId: null,
              action: AuditAction.PermissionChange,
              entity: 'permissions',
              meta: { added: grants, permissionsVersion: PERMISSIONS_VERSION },
            },
            db,
          );
        return rows.length;
      },
    );
    if (changed > 0)
      this.logger.log(`Granted new permissions in ${changed} GA(s)`);
  }

  /** The matrix of the GA and every permission there is. */
  async matrix(scope: Scope) {
    const settings = await this.settings.getSettings(scope);
    // Decided 11/12/2026: what only the GA director and Admin hold is not offered to other roles
    return {
      grants: settings.grants,
      catalog: Object.values(Permission).filter(
        (permission) => !RUNNER_ONLY_PERMISSIONS.includes(permission),
      ),
    };
  }

  /** Section 4.2: changes apply on the next request because the Actor is rebuilt every time. */
  async updateGrants(
    scope: Scope,
    actorId: string,
    grants: Grants,
  ): Promise<void> {
    await this.tenantDb.run(scope, async (db) => {
      const current = await this.settings.getSettings(scope, db);
      // Decided 11/12/2026: a grant of what only the GA director and Admin hold is dropped
      grants = Object.fromEntries(
        Object.entries(grants).map(([role, list]) => [
          role,
          list.filter(
            (permission) => !RUNNER_ONLY_PERMISSIONS.includes(permission),
          ),
        ]),
      ) as Grants;
      await writeGrants(db, scope.tenantId, grants);
      await this.audit.record(
        {
          tenantId: scope.tenantId,
          userId: actorId,
          action: AuditAction.PermissionChange,
          entity: 'permissions',
          meta: { before: current.grants, after: grants },
        },
        db,
      );
    });
  }
}
