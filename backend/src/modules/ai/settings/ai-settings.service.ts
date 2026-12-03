import { HttpStatus, Injectable } from '@nestjs/common';
import type { EntityManager } from 'typeorm';
import { ApiException, ErrorCode, forbidden } from '../../../common/errors.js';
import type { Actor, Scope } from '../../../common/rbac.js';
import { TenantDb } from '../../../core/tenancy/tenant-db.js';
import { AuditAction, AuditService } from '../../audit/audit.api.js';
import { PlanLimitsService } from '../../tenants/tenants.api.js';
import { AI_TIERS } from '../adapters/ai-providers.constants.js';
import type { AiTier } from '../adapters/ai-providers.constants.js';
import { AiBudgetService } from '../usage/ai-budget.service.js';
import type { UpdateAiSettingsDto } from './ai-settings.dto.js';
import { AiKeysService } from './ai-keys.service.js';
import { readSettings, writeSettings } from './ai-settings.queries.js';
import type { ModelRef } from './ai-settings.rules.js';

/** Section 14.4 and AI-13: whether the GA's assistant is on, its models by tier, its budget. */
@Injectable()
export class AiSettingsService {
  constructor(
    private readonly tenantDb: TenantDb,
    private readonly audit: AuditService,
    private readonly planLimits: PlanLimitsService,
    private readonly keys: AiKeysService,
    private readonly budget: AiBudgetService,
  ) {}

  private scopeOf(actor: Actor): Scope {
    if (!actor.tenantId) throw forbidden();
    return { tenantId: actor.tenantId };
  }

  /** AI-11, AI-13: whether the GA's assistant is on, and its model for each tier. */
  async chatSettings(
    scope: Scope,
    outer?: EntityManager,
  ): Promise<{
    enabled: boolean;
    tiers: Record<AiTier, ModelRef>;
    router: ModelRef;
  }> {
    const settings = await this.tenantDb.run(
      scope,
      (db) => readSettings(db, scope.tenantId),
      outer,
    );
    return {
      enabled: settings.enabled,
      tiers: settings.tiers,
      router: settings.router,
    };
  }

  /** Section 17.13 GET /ai/admin/settings */
  async view(actor: Actor) {
    const scope = this.scopeOf(actor);
    return this.tenantDb.run(scope, async (db) => {
      const settings = await readSettings(db, scope.tenantId);
      return {
        enabled: settings.enabled,
        tiers: settings.tiers,
        router: settings.router,
        monthlyTokenLimit: settings.monthlyTokenLimit,
        planTokenLimit: (await this.planLimits.limits(scope, db))
          .aiTokensPerMonth,
        usedThisMonth: await this.budget.usedThisMonth(db, scope),
        updatedAt: settings.updatedAt,
        providers: await this.keys.providers(db, scope),
      };
    });
  }

  /** Section 17.13 PUT /ai/admin/settings. Audited with before and after. */
  async update(actor: Actor, dto: UpdateAiSettingsDto): Promise<void> {
    const scope = this.scopeOf(actor);
    const plain = (ref: ModelRef): ModelRef => ({
      provider: ref.provider,
      model: ref.model,
    });
    const after = {
      enabled: dto.enabled,
      tiers: Object.fromEntries(
        AI_TIERS.map((tier) => [tier, plain(dto.tiers[tier])]),
      ) as Record<AiTier, ModelRef>,
      router: plain(dto.router),
      monthlyTokenLimit: dto.monthlyTokenLimit,
    };
    await this.tenantDb.run(scope, async (db) => {
      // Section 5.2: the GA's own limit stays within its plan (0 = "no limit" is not allowed then)
      const { aiTokensPerMonth } = await this.planLimits.limits(scope, db);
      if (
        aiTokensPerMonth !== null &&
        (dto.monthlyTokenLimit === 0 ||
          dto.monthlyTokenLimit > aiTokensPerMonth)
      )
        throw new ApiException(HttpStatus.BAD_REQUEST, ErrorCode.PlanAiLimit);
      // Locked, so two saves cannot both read the same "before"
      const before = await readSettings(db, scope.tenantId, true);
      await writeSettings(db, scope.tenantId, actor.id, after);
      await this.audit.record(
        {
          tenantId: scope.tenantId,
          userId: actor.id,
          action: AuditAction.SettingsChange,
          entity: 'ai_settings',
          meta: {
            before: {
              enabled: before.enabled,
              tiers: before.tiers,
              router: before.router,
              monthlyTokenLimit: before.monthlyTokenLimit,
            },
            after,
          },
        },
        db,
      );
    });
  }
}
