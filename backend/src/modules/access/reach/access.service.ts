import { Injectable } from '@nestjs/common';
import type { EntityManager } from 'typeorm';
import { Permission, Role } from '../../../common/rbac.js';
import type { Actor } from '../../../common/rbac.js';
import { AgentsService } from '../../agents/agents.api.js';

/**
 * Record-level visibility (the CRM "sharing model"): which agents' records a person may see.
 * Every list asks here, so the rule lives in one place (LEAD-6, SCOPE-1..3).
 */
@Injectable()
export class AccessService {
  constructor(private readonly agents: AgentsService) {}

  /**
   * LEAD-6: null when the person sees every lead of the GA (the GA director, or leads.manage,
   * Admin, who sees them without the phone). Changed 15/12/2026 (owner): a line manager (UM, BM)
   * sees the leads of their whole line again (SCOPE-1), which 27/11/2026 had taken away; an FC sees
   * their own. Computed on the server (SCOPE-2).
   */
  async leadAgentCodes(
    actor: Actor,
    db?: EntityManager,
  ): Promise<string[] | null> {
    if (
      actor.roles.includes(Role.GAD) ||
      actor.permissions.includes(Permission.LeadsManage)
    )
      return null;
    return this.lineCodes(actor, db);
  }

  /**
   * SCOPE-1, decided 15/12/2026 (owner): the agent codes whose customers (leads and clients) this
   * person looks after or, as a line manager (UM, BM), oversees: their own code and, for a line
   * manager, every agent below them on the tree. Empty without an agent code.
   */
  async lineCodes(actor: Actor, db?: EntityManager): Promise<string[]> {
    if (!actor.agentCode) return [];
    if (actor.reach !== 'DOWNLINE') return [actor.agentCode];
    return this.agents.scopeCodes(actor, db);
  }
}
