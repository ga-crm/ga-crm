import { Injectable } from '@nestjs/common';
import type { Actor } from '../../../common/rbac.js';
import { daysSince } from '../shared/report-period.rules.js';
import { ReportAccess } from '../shared/report-scope.access.js';
import { treeAgents } from '../shared/report-tree.queries.js';
import { addMetrics, buildReportTree } from '../shared/report-tree.rules.js';
import type { Metrics } from '../shared/report-tree.rules.js';
import { openLeads } from './pipeline.queries.js';

/** R5 (section 13.2) in the agent-tree layout (RPT-1). */
@Injectable()
export class PipelineService {
  constructor(private readonly reports: ReportAccess) {}

  /**
   * R5 (section 13.2): the leads still in the pipeline, by agent and stage, with the expected value
   * (the lead's value) and how long they have sat in their stage. A snapshot, so no period.
   */
  async pipeline(actor: Actor) {
    return this.reports.run(actor, async (db, scope) => {
      const now = new Date();
      const leads = await openLeads(db, scope);
      const byAgent = new Map<string, Metrics>();
      const unassigned: Metrics | undefined = scope.all ? {} : undefined;
      for (const lead of leads) {
        const target = lead.agentCode
          ? (byAgent.get(lead.agentCode) ?? {})
          : unassigned;
        if (!target) continue;
        const value = Number(lead.valueVnd ?? 0);
        addMetrics(target, {
          open: 1,
          apeTotal: value,
          [`count:${lead.stage}`]: 1,
          [`ape:${lead.stage}`]: value,
          [`days:${lead.stage}`]: daysSince(lead.since, now),
        });
        if (lead.agentCode) byAgent.set(lead.agentCode, target);
      }
      return buildReportTree(await treeAgents(db, scope), byAgent, unassigned);
    });
  }
}
