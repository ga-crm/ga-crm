import { Injectable } from '@nestjs/common';
import type { Actor } from '../../../common/rbac.js';
import { handoverHistory } from '../../leads/leads.api.js';
import type { ReportRangeDto } from '../shared/report.dto.js';
import { ReportAccess } from '../shared/report-scope.access.js';
import { treeAgents } from '../shared/report-tree.queries.js';
import { buildReportTree } from '../shared/report-tree.rules.js';
import type { Metrics } from '../shared/report-tree.rules.js';
import {
  assigneeChanges,
  leadContacts,
  reassignedLeads,
} from './handovers.queries.js';

/** R8 (section 13.2) in the agent-tree layout (RPT-1). */
@Injectable()
export class HandoversService {
  constructor(private readonly reports: ReportAccess) {}

  /**
   * R8 (section 13.2, LEAD-28): per agent, leads received and handed over in the period, handovers
   * with no contact, and the days held before a handover.
   */
  async handovers(actor: Actor, query: ReportRangeDto) {
    const { from, to, start, end } = this.reports.period(query);
    return this.reports.run(actor, async (db, scope) => {
      const leads = await reassignedLeads(db, scope.tenantId, start, end);
      const ids = leads.map((lead) => lead.id);
      const rows = ids.length
        ? await assigneeChanges(db, scope.tenantId, ids)
        : [];
      const contacts = ids.length
        ? await leadContacts(db, scope.tenantId, ids)
        : [];
      const inScope = (code: string) => scope.all || scope.codes.includes(code);
      const counts = new Map<string, Metrics>();
      const bump = (code: string, key: string, by = 1) => {
        if (!inScope(code)) return;
        const row = counts.get(code) ?? {};
        row[key] = (row[key] ?? 0) + by;
        counts.set(code, row);
      };
      const now = new Date();
      for (const lead of leads) {
        const spans = handoverHistory({
          rows: rows.filter((row) => row.leadId === lead.id),
          contacts: contacts.filter((item) => item.leadId === lead.id),
          currentAgent: lead.agentCode,
          createdAt: lead.createdAt,
          assignedAt: lead.assignedAt,
          now,
        });
        for (const span of spans) {
          if (span.from >= start && span.from < end)
            bump(span.agentCode, 'received');
          if (span.to && span.to >= start && span.to < end) {
            bump(span.agentCode, 'handedOver');
            bump(span.agentCode, 'holdDays', span.days);
            if (span.contacts === 0) bump(span.agentCode, 'noContact');
          }
        }
      }
      return {
        from,
        to,
        ...buildReportTree(await treeAgents(db, scope), counts),
      };
    });
  }
}
