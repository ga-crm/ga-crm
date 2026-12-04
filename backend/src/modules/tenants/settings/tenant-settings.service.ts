import { HttpStatus, Injectable } from '@nestjs/common';
import type { EntityManager } from 'typeorm';
import { ApiException, ErrorCode, notFound } from '../../../common/errors.js';
import type { Scope } from '../../../common/rbac.js';
import { TenantDb } from '../../../core/tenancy/tenant-db.js';
import { AuditAction, AuditService } from '../../audit/audit.api.js';
import { PlanLimitsService } from '../plan-limits/plan-limits.service.js';
import { limitsOf } from '../plan-limits/plan-limits.rules.js';
import { TenantRegistryService } from '../registry/tenant-registry.service.js';
import {
  DEFAULT_LEAD_RULES,
  TenantSettings,
  type LeadRules,
} from '../shared/tenant.entities.js';
import { quietHoursOf } from './quiet-hours.rules.js';
import type { UpdateSettingsDto } from './settings.dto.js';
import {
  lockSettings,
  settingsOf,
  writeSettings,
} from './tenant-settings.queries.js';

/** Section 5.2 and 17.4: the GA settings, read by every module and saved by the GA director. */
@Injectable()
export class TenantSettingsService {
  constructor(
    private readonly tenantDb: TenantDb,
    private readonly audit: AuditService,
    private readonly registry: TenantRegistryService,
    private readonly planLimits: PlanLimitsService,
  ) {}

  getSettings(scope: Scope, db?: EntityManager): Promise<TenantSettings> {
    return this.tenantDb.run(
      scope,
      async (tx) => {
        const settings = await settingsOf(tx, scope.tenantId);
        if (!settings) throw notFound();
        return settings;
      },
      db,
    );
  }

  /** Section 5.2: the GA settings screen, with what the GA may only look at (plan, usage). */
  settingsView(scope: Scope) {
    return this.tenantDb.run(scope, async (db) => {
      const tenant = await this.registry.getById(scope, db);
      const settings = await this.getSettings(scope, db);
      const users = await this.planLimits.countSeats(scope, db);
      return {
        version: settings.version,
        gaCode: tenant.gaCode,
        gaName: tenant.name,
        profile: {
          displayName: settings.profile?.displayName ?? '',
          address: settings.profile?.address ?? '',
        },
        leadRules: { ...DEFAULT_LEAD_RULES, ...settings.leadRules },
        notifications: {
          quietHours: quietHoursOf(
            (settings.notifications as { quietHours?: unknown })?.quietHours,
          ),
        },
        security: { mfaForAll: !!settings.security?.mfaForAll },
        plan: { name: tenant.plan, users, limits: limitsOf(tenant) },
      };
    });
  }

  /** LEAD-29: the hours a GA gives its agents for the first contact. */
  async leadRules(scope: Scope, db?: EntityManager): Promise<LeadRules> {
    const settings = await this.getSettings(scope, db);
    return { ...DEFAULT_LEAD_RULES, ...settings.leadRules };
  }

  /**
   * Section 5.2: GA_HEAD saves the form. The write only matches the version the form was opened
   * with, so a form left open cannot silently overwrite a newer save (`409 stale_settings`).
   */
  async updateSettings(
    scope: Scope,
    actorId: string,
    dto: UpdateSettingsDto,
  ): Promise<void> {
    await this.tenantDb.run(scope, async (db) => {
      const current = await this.getSettings(scope, db);
      const notifications = (current.notifications ?? {}) as {
        quietHours?: unknown;
      };
      const before = {
        profile: { ...current.profile },
        leadRules: { ...DEFAULT_LEAD_RULES, ...current.leadRules },
        notifications: {
          ...notifications,
          quietHours: quietHoursOf(notifications.quietHours),
        },
        security: { mfaForAll: !!current.security?.mfaForAll },
      };
      // Plain objects: DTO class instances would carry their prototype into the JSON
      const defined = <T extends object>(value?: T) =>
        Object.fromEntries(
          Object.entries(value ?? {}).filter(([, item]) => item !== undefined),
        ) as Partial<T>;
      const after = {
        profile: { ...before.profile, ...defined(dto.profile) },
        leadRules: { ...before.leadRules, ...defined(dto.leadRules) },
        // NTF-3: quiet hours of the GA's notifications
        notifications: dto.notifications
          ? {
              ...before.notifications,
              quietHours: {
                from: dto.notifications.quietHours.from,
                to: dto.notifications.quietHours.to,
              },
            }
          : before.notifications,
        // USER-16
        security: dto.security
          ? { mfaForAll: dto.security.mfaForAll }
          : before.security,
      };
      if (!(await writeSettings(db, scope.tenantId, dto.version, after)))
        throw new ApiException(HttpStatus.CONFLICT, ErrorCode.StaleSettings);
      await this.audit.record(
        {
          tenantId: scope.tenantId,
          userId: actorId,
          action: AuditAction.SettingsChange,
          entity: 'settings',
          meta: { before, after },
        },
        db,
      );
    });
  }

  /** ROLE-5: concurrent "last GA_HEAD" checks of one tenant wait for each other. */
  async lockHeads(scope: Scope, db: EntityManager): Promise<void> {
    await lockSettings(db, scope.tenantId);
  }
}
