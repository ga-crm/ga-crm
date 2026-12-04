import { Injectable } from '@nestjs/common';
import type { Actor } from '../../../common/rbac.js';
import { ClientListService, LIST_SIGNALS } from '../../clients/clients.api.js';
import type { ReportRangeDto } from '../shared/report.dto.js';
import { vietnamDay } from '../shared/report-period.rules.js';
import { ReportAccess } from '../shared/report-scope.access.js';
import { treeAgents } from '../shared/report-tree.queries.js';
import { buildReportTree } from '../shared/report-tree.rules.js';
import type { Metrics } from '../shared/report-tree.rules.js';
import { clientOwners, clientWork } from './care.queries.js';

/** R7 (section 13.2) in the agent-tree layout (RPT-1). */
@Injectable()
export class CareService {
  constructor(
    private readonly reports: ReportAccess,
    private readonly clientList: ClientListService,
  ) {}

  /**
   * R7 (section 13.2): per agent, the clients they own that carry each list signal now (SIG-1, the
   * same rules as the client list), and the contacts and notes on clients in the period.
   */
  async care(actor: Actor, query: ReportRangeDto) {
    const { from, to, start, end } = this.reports.period(query);
    return this.reports.run(actor, async (db, scope) => {
      const today = vietnamDay(new Date());
      const reach = { all: scope.all, codes: scope.codes };
      const counts = new Map<string, Metrics>();
      const bump = (code: string, key: string, by = 1) => {
        if (!scope.all && !scope.codes.includes(code)) return;
        const row = counts.get(code) ?? {};
        row[key] = (row[key] ?? 0) + by;
        counts.set(code, row);
      };
      for (const client of await clientOwners(db, scope))
        for (const code of client.ownerAgentCodes) bump(code, 'clients');
      for (const signal of LIST_SIGNALS) {
        const clause = await this.clientList.signalClause(
          scope,
          reach,
          signal,
          today,
          db,
        );
        for (const client of await clientOwners(db, scope, clause))
          for (const code of client.ownerAgentCodes) bump(code, signal);
      }
      const work = await clientWork(db, scope, start, end);
      const contacted = new Set<string>();
      for (const item of work) {
        if (item.type === 'NOTE') bump(item.agentCode, 'notes');
        else {
          bump(item.agentCode, 'contacts');
          const key = `${item.agentCode}|${item.clientId}`;
          if (!contacted.has(key)) {
            contacted.add(key);
            bump(item.agentCode, 'clientsContacted');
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
