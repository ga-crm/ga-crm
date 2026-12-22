import { Injectable } from '@nestjs/common';
import type { EntityManager } from 'typeorm';
import type { Actor } from '../../../common/rbac.js';
import { AgentsService } from '../../agents/agents.api.js';
import { LeadAccess } from '../shared/lead.access.js';
import type { Lead } from '../shared/lead.entities.js';
import { searchLeads } from '../shared/lead-search.queries.js';
import { latestLeads, leadsWithIds } from './lead-tag.queries.js';

/**
 * Decided 22/12/2026 (owner): a lead tagged in a chat message. What each person finds and reads
 * follows the lead list: the leads they see (LEAD-6), a phone only where they see it (PDP-3).
 */
@Injectable()
export class LeadTagService {
  constructor(
    private readonly leadAccess: LeadAccess,
    private readonly agents: AgentsService,
  ) {}

  /** Leads by name, or by phone for whoever sees that phone. */
  async search(actor: Actor, q: string, limit: number, db: EntityManager) {
    const line = await this.leadAccess.lineOf(actor, db);
    const builder = await this.leadAccess.visibleLeads(actor, db);
    return this.cards(
      actor,
      await latestLeads(searchLeads(builder, actor, q, line), limit),
      db,
    );
  }

  /** The cards of these leads; one this person does not see is left out (TEN-3). */
  async byIds(actor: Actor, ids: readonly string[], db: EntityManager) {
    if (ids.length === 0) return [];
    const builder = await this.leadAccess.visibleLeads(actor, db);
    return this.cards(actor, await leadsWithIds(builder, ids), db);
  }

  private async cards(actor: Actor, leads: Lead[], db: EntityManager) {
    const line = await this.leadAccess.lineOf(actor, db);
    const names = await this.agents.namesByCode(
      this.leadAccess.scopeOf(actor),
      leads.flatMap((lead) => lead.assignedAgentCode ?? []),
      db,
    );
    return leads.map((lead) => ({
      kind: 'LEAD' as const,
      id: lead.id,
      name: lead.fullName,
      // PDP-3: masked for whoever sees the lead but not its contact data
      phone: this.leadAccess.phoneFor(actor, lead, line),
      phoneShown: this.leadAccess.seesPhone(actor, lead, line),
      agents: lead.assignedAgentCode
        ? [names.get(lead.assignedAgentCode) ?? lead.assignedAgentCode]
        : [],
      stage: lead.stage,
      careStatus: lead.careStatus,
      interest: lead.interest,
    }));
  }
}
