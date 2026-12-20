import { Injectable } from '@nestjs/common';
import type { Actor } from '../../../common/rbac.js';
import { LeadOptionsService } from '../../leads/leads.api.js';
import { TenantSettingsService } from '../../tenants/tenants.api.js';
import type { ReportRangeDto } from '../shared/report.dto.js';
import { ReportAccess } from '../shared/report-scope.access.js';
import { treeAgents } from '../shared/report-tree.queries.js';
import { addMetrics, buildReportTree } from '../shared/report-tree.rules.js';
import type { Metrics } from '../shared/report-tree.rules.js';
import { conversionRows } from './conversion.queries.js';

/** R1 (section 13.2) in the agent-tree layout (RPT-1). */
@Injectable()
export class ConversionService {
  constructor(
    private readonly reports: ReportAccess,
    private readonly leadOptions: LeadOptionsService,
    private readonly tenantSettings: TenantSettingsService,
  ) {}

  /**
   * R1 (section 13.2): leads by the agent they are assigned to, for leads dated in the period.
   * Contacted = a recorded contact or a status; within 24 hours only counts contacts the CRM timed
   * (LEAD-30); one column per interest of the GA's catalogue; opportunity = the interests flagged
   * "Tính là cơ hội" (OPT-11).
   */
  async conversion(actor: Actor, query: ReportRangeDto) {
    const { from, to } = this.reports.period(query);
    return this.reports.run(actor, async (db, scope) => {
      const { contactDeadlineHours } = await this.tenantSettings.leadRules(
        scope,
        db,
      );
      const overdueBefore = new Date(
        Date.now() - contactDeadlineHours * 3_600_000,
      );
      const rows = await conversionRows(db, scope, from, to, overdueBefore);
      const options = (await this.leadOptions.list(scope, db)).filter(
        (option) => option.kind === 'interest',
      );
      const opportunity = new Set(
        options
          .filter((option) => option.isOpportunity)
          .map((option) => option.code),
      );
      const byAgent = new Map<string, Metrics>();
      let unassigned: Metrics | undefined = scope.all ? {} : undefined;
      for (const row of rows) {
        const { agent, interest } = row;
        const values: Metrics = {
          total: row.total,
          contacted: row.contacted,
          timed: row.timed,
          in24h: row.in24h,
          overdue: row.overdue,
          highPotential: row.highPotential,
          lowPotential: row.lowPotential,
          won: row.won,
          dropped: row.dropped,
          ...(interest && { [`interest:${interest}`]: row.total }),
          ...(interest &&
            opportunity.has(interest) && { opportunity: row.total }),
        };
        const target = agent ? (byAgent.get(agent) ?? {}) : unassigned;
        if (!target) continue;
        addMetrics(target, values);
        if (agent) byAgent.set(agent, target);
        else unassigned = target;
      }
      const tree = buildReportTree(
        await treeAgents(db, scope),
        byAgent,
        unassigned,
      );
      // OPT-11: a column for every interest the GA has, or that a lead in the period carries
      const used = new Set(rows.flatMap((row) => row.interest ?? []));
      return {
        from,
        to,
        ...tree,
        interests: options
          .filter((option) => option.active || used.has(option.code))
          .map((option) => ({
            code: option.code,
            label: option.label,
            isOpportunity: option.isOpportunity,
          })),
      };
    });
  }
}
