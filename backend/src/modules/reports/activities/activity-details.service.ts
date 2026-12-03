import { Injectable } from '@nestjs/common';
import { Role } from '../../../common/rbac.js';
import type { Actor } from '../../../common/rbac.js';
import { hasClientBook } from '../../access/access.api.js';
import { AgentsService } from '../../agents/agents.api.js';
import { ReportAccess } from '../shared/report-scope.access.js';
import type { ActivityDetailsQueryDto } from './activities.dto.js';
import { crmDetails, successDetails } from './activities.queries.js';
import { classifyActivities } from './activity-count.rules.js';
import { toDetailItem } from './activity-details.view.js';

/** R2: the list behind one number of the report (decided 26/11/2026). */
@Injectable()
export class ActivityDetailsService {
  constructor(
    private readonly reports: ReportAccess,
    private readonly agents: AgentsService,
  ) {}

  /**
   * Decided 26/11/2026: the activities behind one number of R2, with whether each counts and why
   * not (a repeat of the same person that day, or a Success draft / rejected row), so a manager can
   * check it against the lead or Success. Only agents in the viewer's report (RPT-3). Someone
   * without a client book sees no Success content or client name (CUS-16); Admin has one since
   * 27/11/2026. Phones are never part of it.
   */
  async activityDetails(actor: Actor, query: ActivityDetailsQueryDto) {
    const { from, to, start, end } = this.reports.period(query);
    const LIMIT = 500;
    const detailed = hasClientBook(actor);
    // Decided 29/11/2026: a lead's notes are its assignee's own; the director and Admin read them
    const readsLeadNotes =
      actor.roles.includes(Role.GAD) || actor.roles.includes(Role.Admin);
    return this.reports.run(actor, async (db, scope) => {
      const crm = await crmDetails(db, scope, start, end, query.agents);
      const success = await successDetails(db, scope, from, to, query.agents);
      const names = await this.agents.namesByCode(scope, query.agents, db);
      const viewer = {
        agentCode: actor.agentCode,
        detailed,
        readsLeadNotes,
        names,
      };
      const items = classifyActivities({ crm, success })
        .filter(
          (entry) =>
            (!query.type || entry.type === query.type) &&
            (!query.source || entry.source === query.source),
        )
        .map((entry) => toDetailItem(entry, viewer))
        .sort((a, b) => b.at.getTime() - a.at.getTime());
      return {
        from,
        to,
        total: items.length,
        counted: items.filter((item) => item.counted).length,
        items: items.slice(0, LIMIT),
        truncated: items.length > LIMIT,
      };
    });
  }
}
