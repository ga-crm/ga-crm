import { Injectable } from '@nestjs/common';
import type { EntityManager } from 'typeorm';
import type { Scope } from '../../../common/rbac.js';
import { PlanLimitsService } from '../../tenants/tenants.api.js';
import { readSettings } from '../settings/ai-settings.queries.js';
import { tokensThisMonth } from './ai-usage.queries.js';

/** AI-13: the GA's monthly token budget. */
@Injectable()
export class AiBudgetService {
  constructor(private readonly planLimits: PlanLimitsService) {}

  /**
   * Whether the GA has tokens left this month. The limit is the GA's own (0 = none), capped by
   * its plan (null = none).
   */
  async hasBudget(scope: Scope, db: EntityManager): Promise<boolean> {
    const settings = await readSettings(db, scope.tenantId);
    const plan = (await this.planLimits.limits(scope, db)).aiTokensPerMonth;
    const limits = [settings.monthlyTokenLimit || null, plan].filter(
      (value): value is number => typeof value === 'number' && value > 0,
    );
    if (limits.length === 0) return true;
    return (await tokensThisMonth(db, scope.tenantId)) < Math.min(...limits);
  }

  /** Tokens used this month, for the settings screen. */
  usedThisMonth(db: EntityManager, scope: Scope): Promise<number> {
    return tokensThisMonth(db, scope.tenantId);
  }
}
