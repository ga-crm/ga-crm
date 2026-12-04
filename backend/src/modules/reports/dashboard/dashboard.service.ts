import { Injectable } from '@nestjs/common';
import type { EntityManager } from 'typeorm';
import { forbidden } from '../../../common/errors.js';
import type { Actor } from '../../../common/rbac.js';
import { TenantDb } from '../../../core/tenancy/tenant-db.js';
import { LeadOptionsService } from '../../leads/leads.api.js';
import { DAY_MS } from '../shared/report.constants.js';
import { vietnamDay, vietnamRange } from '../shared/report-period.rules.js';
import { ReportAccess } from '../shared/report-scope.access.js';
import type { ReportScope } from '../shared/report-scope.access.js';
import {
  agentLoads,
  dayCounts,
  sourceCounts,
  stageMoves,
  stageTotals,
} from './dashboard.queries.js';
import { dailyFigures, pipelineByStage } from './dashboard.rules.js';

/** The home page's figures, block by block (RPT-3). */
@Injectable()
export class DashboardService {
  constructor(
    private readonly tenantDb: TenantDb,
    private readonly reports: ReportAccess,
    private readonly leadOptions: LeadOptionsService,
  ) {}

  /**
   * The home dashboard: the leads of the person's report scope (RPT-3) as a few small figures.
   * Counts and sums only, never a lead's name or phone, so the masking rules have nothing to hide.
   * `days` covers the trend, the sources and the contacts per agent; the pipeline is as of now.
   */
  async dashboard(actor: Actor, days: number) {
    if (!actor.tenantId) throw forbidden();
    return this.tenantDb.run({ tenantId: actor.tenantId }, async (db) => {
      const scope = await this.reports.scopeOrNone(actor, db);
      if (!scope) return { available: false as const };
      const now = new Date();
      const to = vietnamDay(now);
      const from = vietnamDay(new Date(now.getTime() - (days - 1) * DAY_MS));
      const { start, end } = vietnamRange(from, to);

      const pipeline = pipelineByStage(await stageTotals(db, scope));
      const openNow = pipeline.reduce((sum, row) => sum + row.count, 0);
      const valueNow = pipeline.reduce((sum, row) => sum + row.valueVnd, 0);
      const { daily, previous } = await this.trend(db, scope, {
        days,
        to,
        start,
        end,
        openNow,
        valueNow,
      });
      const sources = await this.sources(db, scope, from, to);
      const agents = await this.agents(db, scope, start, end);

      return {
        available: true as const,
        scope: scope.all ? 'TENANT' : scope.codes.length > 1 ? 'LINE' : 'OWN',
        days,
        from,
        to,
        totals: {
          openLeads: openNow,
          pipelineValueVnd: valueNow,
          newLeads: daily.reduce((sum, row) => sum + row.created, 0),
          contacted: daily.reduce((sum, row) => sum + row.contacted, 0),
          won: daily.reduce((sum, row) => sum + row.won, 0),
        },
        /** The same figures for the period just before, of the same length (open ones at its end). */
        previous,
        pipeline,
        daily,
        sources,
        agents,
      };
    });
  }

  /**
   * RPT-8: lead days and contact days are Vietnam days. The period before, of the same length, is
   * read too, so each card can say how it moved.
   */
  private async trend(
    db: EntityManager,
    scope: ReportScope,
    period: {
      days: number;
      to: string;
      start: Date;
      end: Date;
      openNow: number;
      valueNow: number;
    },
  ) {
    const { days, to, start, end, openNow, valueNow } = period;
    const prevStart = new Date(start.getTime() - days * DAY_MS);
    const prevFrom = vietnamDay(new Date(prevStart.getTime() + 12 * 3_600_000));
    const perDay = await dayCounts(db, scope, { prevFrom, to, prevStart, end });
    const counted = new Map(perDay.map((row) => [row.day, row]));
    const moves = await stageMoves(db, scope, prevStart);
    const moved = new Map(
      moves.map((row) => [
        row.day,
        { leads: row.leads, value: Number(row.value) },
      ]),
    );
    return dailyFigures({ days, prevStart, counted, moved, openNow, valueNow });
  }

  /** Leads of the period by source, with the GA's labels. */
  private async sources(
    db: EntityManager,
    scope: ReportScope,
    from: string,
    to: string,
  ) {
    const sourceRows = await sourceCounts(db, scope, from, to);
    const labels = new Map(
      (await this.leadOptions.list(scope, db))
        .filter((option) => option.kind === 'source')
        .map((option) => [option.code, option.label]),
    );
    return sourceRows.map((row) => ({
      code: row.code,
      label: row.code ? (labels.get(row.code) ?? row.code) : null,
      count: row.count,
      won: row.won,
    }));
  }

  /** A manager compares agents; a FC alone has nothing to compare. */
  private async agents(
    db: EntityManager,
    scope: ReportScope,
    start: Date,
    end: Date,
  ) {
    if (!(scope.all || scope.codes.length > 1)) return null;
    const rows = await agentLoads(db, scope, start, end);
    return rows.filter((row) => row.open > 0 || row.contacted > 0);
  }
}
