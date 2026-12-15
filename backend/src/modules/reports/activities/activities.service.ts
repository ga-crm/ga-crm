import { Injectable } from '@nestjs/common';
import type { Actor } from '../../../common/rbac.js';
import type { ReportRangeDto } from '../shared/report.dto.js';
import { ReportAccess } from '../shared/report-scope.access.js';
import { treeAgents } from '../shared/report-tree.queries.js';
import { buildReportTree } from '../shared/report-tree.rules.js';
import {
  commentCounts,
  crmContacts,
  noteCounts,
  successActivities,
  successAsOf,
  wonLeads,
} from './activities.queries.js';
import { countActivities } from './activity-count.rules.js';

/** R2 (section 13.2) in the agent-tree layout (RPT-1). */
@Injectable()
export class ActivitiesService {
  constructor(private readonly reports: ReportAccess) {}

  /**
   * R2 (section 13.2): activities by agent over the Vietnam days of the period, from CRM contacts on
   * leads and clients and from 07_Activities, plus the leads each agent won in the period.
   */
  async activities(actor: Actor, query: ReportRangeDto) {
    const { from, to, start, end } = this.reports.period(query);
    return this.reports.run(actor, async (db, scope) => {
      const crm = await crmContacts(db, scope, start, end);
      const success = await successActivities(db, scope, from, to);
      const counts = countActivities({ crm, success });
      // R2: leads won in the period, by their current assignee
      const won = await wonLeads(db, scope, start, end);
      for (const lead of won) {
        const row = counts.get(lead.agentCode) ?? {};
        row.won = (row.won ?? 0) + 1;
        counts.set(lead.agentCode, row);
      }
      // Decided 15/12/2026: comments, a column of their own, not part of the total of contacts, and
      // per Vietnam day (`commentDay:`) for the activity heatmap
      for (const { agentCode, day, n } of await commentCounts(
        db,
        scope,
        start,
        end,
      )) {
        const row = counts.get(agentCode) ?? {};
        row.COMMENT = (row.COMMENT ?? 0) + n;
        row[`commentDay:${day}`] = n;
        counts.set(agentCode, row);
      }
      // Decided 16/12/2026 (owner): an agent's own notes count as activity too, in their own column
      // apart from the total, and per Vietnam day (`noteDay:`) for the heatmap
      for (const { agentCode, day, n } of await noteCounts(
        db,
        scope,
        start,
        end,
      )) {
        const row = counts.get(agentCode) ?? {};
        row.NOTE = (row.NOTE ?? 0) + n;
        row[`noteDay:${day}`] = n;
        counts.set(agentCode, row);
      }
      const asOf = await successAsOf(db, scope.tenantId);
      return {
        from,
        to,
        successAsOf: asOf ?? { lastActivityDate: null, lastImportedAt: null },
        ...buildReportTree(await treeAgents(db, scope), counts),
      };
    });
  }
}
