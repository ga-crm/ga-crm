import { Injectable } from '@nestjs/common';
import type { Actor } from '../../../common/rbac.js';
import { Role } from '../../../common/rbac.js';
import { TenantDb } from '../../../core/tenancy/tenant-db.js';
import { AgentsService } from '../../agents/agents.api.js';
import { LeadAccess } from '../shared/lead.access.js';
import { LeadDeadlineService } from '../shared/lead-deadline.service.js';
import { liveLeads } from '../shared/lead.queries.js';
import {
  assignedTo,
  countLeads,
  distinctValues,
  newCommentLeads,
  newlyAssignedLeads,
  overdueLeads,
  releasedLeads,
  supportedLeads,
  unassignedLeads,
} from './lead-list.queries.js';
import { CampaignStoreService } from '../shared/campaign-store.service.js';

/** LEAD-36: the numbers on the list's tabs, the values its filters offer, and overdue leads. */
@Injectable()
export class LeadCountsService {
  constructor(
    private readonly tenantDb: TenantDb,
    private readonly leadAccess: LeadAccess,
    private readonly agents: AgentsService,
    private readonly deadlines: LeadDeadlineService,
    private readonly campaignStore: CampaignStoreService,
  ) {}

  /**
   * NTF-2: the overdue leads of a manager's morning summary: the GA's for who sees every lead, else
   * those of the manager's line on the agent tree. Only the number: a line manager does not open
   * the leads of their line (decided 27/11/2026), so `visibleLeads` would count only their own.
   */
  async overdueCount(actor: Actor, now = new Date()): Promise<number> {
    const scope = this.leadAccess.scopeOf(actor);
    return this.tenantDb.run(scope, async (db) => {
      const { ms } = await this.deadlines.deadline(scope, db);
      const leads =
        actor.reach === 'DOWNLINE' && !this.leadAccess.manages(actor)
          ? liveLeads(db, scope).andWhere(
              'lead.assignedAgentCode = ANY(:line)',
              { line: await this.agents.scopeCodes(actor, db) },
            )
          : await this.leadAccess.visibleLeads(actor, db);
      return countLeads(overdueLeads(leads, now, ms));
    });
  }

  async counts(actor: Actor) {
    const scope = this.leadAccess.scopeOf(actor);
    return this.tenantDb.run(scope, async (db) => {
      const base = () => this.leadAccess.visibleLeads(actor, db);
      const manages = this.leadAccess.manages(actor);
      const { ms } = await this.deadlines.deadline(scope, db);
      const all = await countLeads(await base());
      const mine = await countLeads(assignedTo(await base(), actor));
      const unassigned = manages
        ? await countLeads(unassignedLeads(await base()))
        : 0;
      const overdue = await countLeads(
        overdueLeads(await base(), new Date(), ms),
      );
      const isNew = await countLeads(newlyAssignedLeads(await base(), actor));
      const newComment = await countLeads(newCommentLeads(await base(), actor));
      const supporting = await countLeads(supportedLeads(await base(), actor));
      // Decided 27/11/2026: the pool, for those who see unassigned leads
      const released =
        manages || actor.roles.includes(Role.GAD)
          ? await countLeads(releasedLeads(await base()))
          : 0;
      return {
        all,
        mine,
        supporting,
        unassigned,
        overdue,
        isNew,
        newComment,
        released,
      };
    });
  }

  async facets(actor: Actor) {
    const scope = this.leadAccess.scopeOf(actor);
    return this.tenantDb.run(scope, async (db) => {
      const distinct = async (column: string) =>
        distinctValues(await this.leadAccess.visibleLeads(actor, db), column);
      const sources = await distinct('source');
      const phoneSources = await distinct('phoneSource');
      const campaignIds = await distinct('campaignId');
      const agentCodes = await distinct('assignedAgentCode');
      const campaigns = await this.campaignStore
        .get()
        .campaignNames(db, scope, campaignIds);
      const agentNames = await this.agents.namesByCode(scope, agentCodes, db);
      return {
        sources: sources.sort((a, b) => a.localeCompare(b)),
        phoneSources: phoneSources.sort((a, b) => a.localeCompare(b)),
        campaigns: [...campaigns].map(([id, name]) => ({ id, name })),
        agents: [...agentNames].map(([code, name]) => ({ code, name })),
      };
    });
  }
}
