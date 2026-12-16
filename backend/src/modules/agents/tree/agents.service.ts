import { Injectable } from '@nestjs/common';
import type { EntityManager } from 'typeorm';
import type { Actor, Scope } from '../../../common/rbac.js';
import { TenantDb } from '../../../core/tenancy/tenant-db.js';
import { STOPPED_AGENT_STATUS } from '../shared/agent.constants.js';
import { workingUserIds } from '../shared/agent-users.queries.js';
import {
  agentNames,
  directManagerCode,
  managerCodes,
  downlineCodes,
  pickerAgents,
} from './agent-tree.queries.js';

/** What the other modules ask of the tree: reach (SCOPE-1 to SCOPE-3), names, pickers. */
@Injectable()
export class AgentsService {
  constructor(private readonly tenantDb: TenantDb) {}

  /**
   * SCOPE-1 to SCOPE-3: the agent codes whose records this person may see. Their own code counts even
   * before the tree is loaded. An FC reaches only themselves, whatever the tree says.
   */
  async scopeCodes(actor: Actor, outer?: EntityManager): Promise<string[]> {
    if (!actor.tenantId || !actor.agentCode || actor.reach === 'NONE')
      return [];
    if (actor.reach === 'OWN') return [actor.agentCode];
    const below = await this.tenantDb.run(
      { tenantId: actor.tenantId },
      (db) => downlineCodes(db, actor.tenantId, actor.agentCode!),
      outer,
    );
    return [actor.agentCode, ...below.map((agent) => agent.agent_code)];
  }

  /** AGT-3: the agent code right above this one on the tree; null at the top. */
  directManager(
    scope: Scope,
    agentCode: string,
    outer?: EntityManager,
  ): Promise<string | null> {
    return this.tenantDb.run(
      scope,
      (db) => directManagerCode(db, scope.tenantId, agentCode),
      outer,
    );
  }

  /** Decided 16/12/2026 (owner): every manager above the agent, who all hear of their work. */
  managersAbove(
    scope: Scope,
    agentCode: string,
    outer?: EntityManager,
  ): Promise<string[]> {
    return this.tenantDb.run(
      scope,
      (db) => managerCodes(db, scope.tenantId, agentCode),
      outer,
    );
  }

  async existingCodes(scope: Scope, codes: string[]): Promise<Set<string>> {
    const found = await this.namesByCode(scope, codes);
    return new Set(found.keys());
  }

  async namesByCode(
    scope: Scope,
    codes: string[],
    outer?: EntityManager,
  ): Promise<Map<string, string>> {
    if (codes.length === 0) return new Map();
    const rows = await this.tenantDb.run(
      scope,
      (db) => agentNames(db, scope.tenantId, codes),
      outer,
    );
    return new Map(rows.map((row) => [row.agent_code, row.name]));
  }

  /**
   * The agents of these codes still on the tree, for checking who a lead or client may go to: an
   * agent removed from the tree (decided 09/12/2026) gets nothing new.
   */
  async onTree(
    scope: Scope,
    codes: string[],
    outer?: EntityManager,
  ): Promise<Map<string, string>> {
    if (codes.length === 0) return new Map();
    const rows = await this.tenantDb.run(
      scope,
      (db) => agentNames(db, scope.tenantId, codes, true),
      outer,
    );
    return new Map(rows.map((row) => [row.agent_code, row.name]));
  }

  /** LEAD-23: agents still working here, for choosing who gets a lead. */
  /** Active agents for a picker; `codes` limits it to a line (open question 4). */
  listForPicker(
    scope: Scope,
    q?: string,
    codes?: string[],
  ): Promise<{ agentCode: string; name: string; rank: string }[]> {
    return this.tenantDb.run(scope, (db) => pickerAgents(db, scope, q, codes));
  }

  /** AGT-7: of these users, the ones whose account is active and whose agent is still working. */
  async workingUsers(
    scope: Scope,
    userIds: string[],
    outer?: EntityManager,
  ): Promise<Set<string>> {
    const rows = await this.tenantDb.run(
      scope,
      (db) => workingUserIds(db, scope.tenantId, userIds, STOPPED_AGENT_STATUS),
      outer,
    );
    return new Set(rows.map((row) => row.id));
  }
}
