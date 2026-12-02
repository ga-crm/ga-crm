import { HttpStatus, Injectable } from '@nestjs/common';
import type { EntityManager } from 'typeorm';
import { ApiException, ErrorCode, forbidden } from '../../../common/errors.js';
import { Permission, Role } from '../../../common/rbac.js';
import type { Actor, Scope } from '../../../common/rbac.js';
import { TenantDb } from '../../../core/tenancy/tenant-db.js';
import { AgentsService } from '../../agents/agents.api.js';
import { DAY_MS, MAX_DAYS } from './report.constants.js';
import type { ReportRangeDto } from './report.dto.js';
import { thisMonth, vietnamRange } from './report-period.rules.js';

/** RPT-3: who the report covers. */
export interface ReportScope extends Scope {
  /** Every agent of the GA, plus "Chưa phân công" in lead reports. */
  all: boolean;
  codes: string[];
}

/**
 * RPT-3: limits a column to the agents of the report. Adds its value to `params` and returns the
 * condition, or nothing for the whole GA.
 */
export function agentFilter(
  scope: ReportScope,
  column: string,
  params: unknown[],
): string {
  return scope.all
    ? ''
    : `AND ${column} = ANY($${params.push(scope.codes)}::text[])`;
}

/** RPT-3 and RPT-4: who a report covers and over which period, read in one transaction. */
@Injectable()
export class ReportAccess {
  constructor(
    private readonly tenantDb: TenantDb,
    private readonly agents: AgentsService,
  ) {}

  /**
   * RPT-3: a FC sees their own row, a manager their line, and GA_HEAD or whoever holds
   * reports.view_all (or manages leads, whose screens already show every lead) the whole GA.
   */
  async scopeOf(actor: Actor, db: EntityManager): Promise<ReportScope> {
    const scope = await this.scopeOrNone(actor, db);
    if (!scope) throw forbidden();
    return scope;
  }

  /** RPT-3, or null for someone with no agents to report on (no agent code, no view_all). */
  async scopeOrNone(
    actor: Actor,
    db: EntityManager,
  ): Promise<ReportScope | null> {
    if (!actor.tenantId) throw forbidden();
    const tenantId = actor.tenantId;
    const all =
      actor.roles.includes(Role.GAD) ||
      actor.permissions.includes(Permission.ReportsViewAll) ||
      actor.permissions.includes(Permission.LeadsManage);
    if (all) return { tenantId, all, codes: [] };
    const codes = await this.agents.scopeCodes(actor, db);
    if (codes.length === 0) return null;
    return { tenantId, all, codes };
  }

  /** One report: its scope and its reads in one transaction, so its figures agree. */
  run<T>(
    actor: Actor,
    work: (db: EntityManager, scope: ReportScope) => Promise<T>,
  ): Promise<T> {
    if (!actor.tenantId) throw forbidden();
    return this.tenantDb.run({ tenantId: actor.tenantId }, async (db) =>
      work(db, await this.scopeOf(actor, db)),
    );
  }

  /** RPT-4 + RPT-8: the period, this month by default. */
  period(query: ReportRangeDto) {
    const fallback = thisMonth(new Date());
    const from = query.from ?? fallback.from;
    const to = query.to ?? fallback.to;
    const { start, end } = vietnamRange(from, to);
    if (start >= end || end.getTime() - start.getTime() > MAX_DAYS * DAY_MS)
      throw new ApiException(HttpStatus.BAD_REQUEST, ErrorCode.InvalidInput, {
        issues: [{ path: 'to', message: 'range' }],
      });
    return { from, to, start, end };
  }
}
