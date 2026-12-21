import { Injectable } from '@nestjs/common';
import type { EntityManager } from 'typeorm';
import { forbidden } from '../../../common/errors.js';
import { todayInVietnam } from '../../../common/validators.js';
import type { Actor } from '../../../common/rbac.js';
import { TenantDb } from '../../../core/tenancy/tenant-db.js';
import { AgentsService } from '../../agents/agents.api.js';
import { LeadOptionsService } from '../options/lead-options.service.js';
import { LeadAccess } from '../shared/lead.access.js';
import { LeadDeadlineService } from '../shared/lead-deadline.service.js';
import { LEAD_STAGES } from '../shared/lead.rules.js';
import type { LeadStage } from '../shared/lead.rules.js';
import { tallyByAgent } from './lead-list.queries.js';
import { trackingByAgent } from './lead-tracking.queries.js';
import {
  trackingColumns,
  trackingPeriods,
  trackingSheet,
} from './lead-tracking.rules.js';

/** One row of the overview: an agent, or nobody for the leads not assigned yet. */
export interface AgentLeadOverview {
  agentCode: string | null;
  name: string | null;
  rank: string | null;
  /** Still on the tree and working: false for an agent who stopped but still holds leads. */
  working: boolean;
  total: number;
  stages: Record<LeadStage, number>;
  overdue: number;
  unseen: number;
  /**
   * Decided 10/12/2026 (owner): received this calendar month (LEAD-5 lead date, Vietnam time);
   * still open with an interest the GA marks as an opportunity; contacted at least once; with a
   * TVV status, care status or progress note written. "Not contacted" and "not reported" are the
   * total less these.
   */
  newThisMonth: number;
  potential: number;
  contacted: number;
  reported: number;
}

const COUNTS = [
  'overdue',
  'unseen',
  'newThisMonth',
  'potential',
  'contacted',
  'reported',
] as const;

const noStages = () =>
  Object.fromEntries(LEAD_STAGES.map((stage) => [stage, 0])) as Record<
    LeadStage,
    number
  >;

/**
 * Decided 09/12/2026 (owner): the lead list's "Theo nhân viên" tab, how many leads each agent holds
 * and where they stand, for whoever manages the GA's leads (they already see every lead, LEAD-6).
 * Changed 15/12/2026 (owner): a line manager (UM, BM) has the tab too, with the agents of their line
 * only. Every working agent has a row, so one with nothing to do shows too. Counts only: an agent's
 * customers open through the list, which masks phones as it always does (PDP-3).
 */
@Injectable()
export class LeadAgentOverviewService {
  constructor(
    private readonly tenantDb: TenantDb,
    private readonly leadAccess: LeadAccess,
    private readonly agents: AgentsService,
    private readonly deadlines: LeadDeadlineService,
    private readonly options: LeadOptionsService,
  ) {}

  /**
   * Decided 13/12/2026 (owner): the same agents laid out as the GA's "Theo dõi lead theo nhân viên"
   * sheet, by the interests, care statuses and sources of its catalogue (lead-tracking.rules.ts).
   * Counts only (PDP-3).
   */
  async tracking(
    actor: Actor,
    range: { from?: string; to?: string; care?: string } = {},
  ) {
    this.mayOverview(actor);
    const scope = this.leadAccess.scopeOf(actor);
    const everyone = await this.agents.listForPicker(scope);
    const columns = trackingColumns(await this.options.list(scope));
    return this.tenantDb.run(scope, async (db) => {
      const working = await this.withRow(actor, everyone, db);
      // Decided 15/12/2026 (owner): the leads received in the range; "new today / this week / this
      // month" count back from its last day
      const leads = await this.leadAccess.visibleLeads(actor, db, {
        reachOnly: true,
      });
      if (range.from)
        leads.andWhere('lead.leadDate >= :rangeFrom', {
          rangeFrom: range.from,
        });
      if (range.to)
        leads.andWhere('lead.leadDate <= :rangeTo', { rangeTo: range.to });
      // Decided 22/12/2026 (owner): only the leads with one care result, as the lead list filters
      if (range.care === 'NONE') leads.andWhere('lead.careStatus IS NULL');
      else if (range.care)
        leads.andWhere('lead.careStatus = :rangeCare', {
          rangeCare: range.care,
        });
      const tallies = await trackingByAgent(
        leads,
        new Date(),
        trackingPeriods(range.to ?? todayInVietnam()),
      );
      const onPicker = new Set(working.map((agent) => agent.agentCode));
      const stopped = tallies
        .map((tally) => tally.code)
        .filter((code): code is string => !!code && !onPicker.has(code));
      const names = await this.agents.namesByCode(scope, stopped, db);
      return trackingSheet(columns, working, tallies, names);
    });
  }

  /** Lead managers, and since 15/12/2026 line managers (UM, BM) for their line. */
  private mayOverview(actor: Actor): void {
    if (
      !this.leadAccess.manages(actor) &&
      !(actor.reach === 'DOWNLINE' && actor.agentCode)
    )
      throw forbidden();
  }

  /** The working agents with a row: every one for a lead manager, the line for a line manager. */
  private async withRow<T extends { agentCode: string }>(
    actor: Actor,
    working: T[],
    db: EntityManager,
  ): Promise<T[]> {
    if (this.leadAccess.manages(actor)) return working;
    const line = new Set(await this.leadAccess.lineOf(actor, db));
    return working.filter((agent) => line.has(agent.agentCode));
  }

  async overview(actor: Actor): Promise<{ items: AgentLeadOverview[] }> {
    this.mayOverview(actor);
    const scope = this.leadAccess.scopeOf(actor);
    const everyone = await this.agents.listForPicker(scope);
    return this.tenantDb.run(scope, async (db) => {
      const working = await this.withRow(actor, everyone, db);
      const { ms } = await this.deadlines.deadline(scope, db);
      const tallies = await tallyByAgent(
        await this.leadAccess.visibleLeads(actor, db, { reachOnly: true }),
        new Date(),
        ms,
        `${todayInVietnam().slice(0, 7)}-01`,
      );
      const rows = new Map<string | null, AgentLeadOverview>();
      const row = (agentCode: string | null) => {
        let found = rows.get(agentCode);
        if (!found) {
          found = {
            agentCode,
            name: null,
            rank: null,
            working: false,
            total: 0,
            stages: noStages(),
            ...(Object.fromEntries(COUNTS.map((key) => [key, 0])) as Record<
              (typeof COUNTS)[number],
              number
            >),
          };
          rows.set(agentCode, found);
        }
        return found;
      };
      for (const agent of working)
        Object.assign(row(agent.agentCode), {
          name: agent.name,
          rank: agent.rank,
          working: true,
        });
      for (const tally of tallies) {
        const target = row(tally.code);
        target.total += tally.total;
        target.stages[tally.stage as LeadStage] += tally.total;
        for (const key of COUNTS) target[key] += tally[key];
      }
      // An agent who stopped but still holds leads: their name, since they are off the picker
      const stopped = [...rows.values()]
        .filter((item) => item.agentCode && !item.name)
        .map((item) => item.agentCode!);
      const names = await this.agents.namesByCode(scope, stopped, db);
      for (const code of stopped) row(code).name = names.get(code) ?? null;
      // Unassigned leads first, then whoever holds the most
      const items = [...rows.values()].sort(
        (a, b) =>
          Number(b.agentCode === null) - Number(a.agentCode === null) ||
          b.total - a.total ||
          (a.name ?? '').localeCompare(b.name ?? '', 'vi'),
      );
      return {
        items: items.filter(
          (item) => item.agentCode !== null || item.total > 0,
        ),
      };
    });
  }
}
