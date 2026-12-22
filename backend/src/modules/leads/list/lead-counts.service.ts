import { Injectable } from '@nestjs/common';
import type { Actor, Scope } from '../../../common/rbac.js';
import { Role } from '../../../common/rbac.js';
import { TenantDb } from '../../../core/tenancy/tenant-db.js';
import { AgentsService } from '../../agents/agents.api.js';
import { LeadAccess } from '../shared/lead.access.js';
import { LeadDeadlineService } from '../shared/lead-deadline.service.js';
import {
  assignedTo,
  countLeads,
  distinctValues,
  newCommentLeads,
  newlyAssignedLeads,
  overdueLeads,
  unloggedLeads,
  releasedLeads,
  supportedLeads,
  unassignedLeads,
} from './lead-list.queries.js';
import {
  careDueByAgent,
  careDueLeads,
} from '../shared/lead-care-due.queries.js';
import {
  nextMissedByAgent,
  nextMissedLeads,
} from '../care/lead-next-missed.queries.js';
import { LEAD_POOLS } from './lead-pool.constants.js';
import type { LeadPool } from './lead-pool.constants.js';
import { heldLeads, poolLeads } from './lead-pool.queries.js';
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
   * those of the manager's line on the agent tree, which they open again since 15/12/2026.
   */
  async overdueCount(actor: Actor, now = new Date()): Promise<number> {
    const scope = this.leadAccess.scopeOf(actor);
    return this.tenantDb.run(scope, async (db) => {
      const { ms } = await this.deadlines.deadline(scope, db);
      // A line manager's summary counts their line, not the leads they only support
      const leads = await this.leadAccess.visibleLeads(actor, db, {
        reachOnly: actor.reach === 'DOWNLINE',
      });
      return countLeads(overdueLeads(leads, now, ms));
    });
  }

  /**
   * Decided 22/12/2026 (owner): the leads past their care cadence of a line manager's line, or of
   * the GA for the director and Admin, for the morning notice (those they only support left out).
   */
  async careDueCount(actor: Actor, now = new Date()): Promise<number> {
    const scope = this.leadAccess.scopeOf(actor);
    return this.tenantDb.run(scope, async (db) =>
      countLeads(
        careDueLeads(
          await this.leadAccess.visibleLeads(actor, db, { reachOnly: true }),
          now,
        ),
      ),
    );
  }

  /** Decided 22/12/2026 (owner): a GA's leads past their care cadence, by the agent holding them. */
  careDueByAgent(scope: Scope, now: Date) {
    return this.tenantDb.run(scope, (db) =>
      careDueByAgent(db, scope.tenantId, now),
    );
  }

  /** Decided 22/12/2026 (owner): as `careDueCount`, the leads past their promised day. */
  async nextMissedCount(actor: Actor, now = new Date()): Promise<number> {
    const scope = this.leadAccess.scopeOf(actor);
    return this.tenantDb.run(scope, async (db) =>
      countLeads(
        nextMissedLeads(
          await this.leadAccess.visibleLeads(actor, db, { reachOnly: true }),
          now,
        ),
      ),
    );
  }

  /** Decided 22/12/2026 (owner): a GA's leads past their promised day, by the agent holding them. */
  nextMissedByAgent(scope: Scope, now: Date) {
    return this.tenantDb.run(scope, (db) =>
      nextMissedByAgent(db, scope.tenantId, now),
    );
  }

  async counts(actor: Actor) {
    const scope = this.leadAccess.scopeOf(actor);
    return this.tenantDb.run(scope, async (db) => {
      const base = () => this.leadAccess.visibleLeads(actor, db);
      const manages = this.leadAccess.manages(actor);
      const { ms } = await this.deadlines.deadline(scope, db);
      // Decided 17/12/2026 (owner): "Lead hoạt động" counts only the leads someone holds
      const all = await countLeads(heldLeads(await base()));
      const mine = await countLeads(assignedTo(await base(), actor));
      const unassigned = manages
        ? await countLeads(unassignedLeads(await base()))
        : 0;
      const overdue = await countLeads(
        overdueLeads(await base(), new Date(), ms),
      );
      const unlogged = await countLeads(unloggedLeads(await base()));
      const careDue = await countLeads(careDueLeads(await base(), new Date()));
      const nextMissed = await countLeads(
        nextMissedLeads(await base(), new Date()),
      );
      const isNew = await countLeads(newlyAssignedLeads(await base(), actor));
      const newComment = await countLeads(newCommentLeads(await base(), actor));
      const supporting = await countLeads(supportedLeads(await base(), actor));
      // Decided 27/11/2026: the pool, for those who see unassigned leads
      const released =
        manages || actor.roles.includes(Role.GAD)
          ? await countLeads(releasedLeads(await base()))
          : 0;
      // Decided 17/12/2026 (owner): each group of "Lead chưa phân công", for who gives leads out
      const pool: Partial<Record<LeadPool, number>> = {};
      if (manages)
        for (const kind of LEAD_POOLS)
          pool[kind] = await countLeads(poolLeads(await base(), kind));
      return {
        all,
        pool,
        mine,
        supporting,
        unassigned,
        overdue,
        unlogged,
        careDue,
        nextMissed,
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
