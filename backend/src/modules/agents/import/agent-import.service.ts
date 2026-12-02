import { Injectable } from '@nestjs/common';
import type { EntityManager } from 'typeorm';
import { normalizeName } from '../../../common/normalize.js';
import type { Scope } from '../../../common/rbac.js';
import { withoutNulls } from '../../../core/persistence/ids.js';
import { downlineCodes } from '../tree/agent-tree.queries.js';
import type { AgentPlan, ExistingAgent } from './agent-import-plan.rules.js';
import {
  agentCodesOf,
  agentsOfTenant,
  insertAgents,
  markAgentsSeen,
  updateAgents,
} from './agent-import.queries.js';

/**
 * Sections 15.2 and 22.2: what 01_Agents reads and writes on the tree. The imports module runs
 * the session and calls this inside its transactions; the plan itself is agent-import-plan.rules.ts.
 */
@Injectable()
export class AgentImportService {
  /** The agents of the GA by code, for the plan to compare with. */
  async existing(
    scope: Scope,
    db: EntityManager,
  ): Promise<Map<string, ExistingAgent>> {
    const current = await agentsOfTenant(db, scope.tenantId);
    return new Map(
      current.map((agent) => [
        agent.agentCode,
        withoutNulls(agent) as unknown as ExistingAgent,
      ]),
    );
  }

  /** SCOPE-2: the agent codes under an uploader in the tree. */
  async downline(
    tenantId: string | null,
    agentCode: string,
    db: EntityManager,
  ): Promise<string[]> {
    return (await downlineCodes(db, tenantId, agentCode)).map(
      (agent) => agent.agent_code,
    );
  }

  /** Every agent code on the GA's tree. */
  codes(scope: Scope, db: EntityManager): Promise<string[]> {
    return agentCodesOf(db, scope.tenantId);
  }

  /** IMP-3 step 5: the planned agents, inside the commit transaction. */
  async apply(
    plan: AgentPlan,
    scope: Scope,
    importId: string,
    now: Date,
    db: EntityManager,
  ): Promise<void> {
    await insertAgents(
      db,
      plan.writes
        .filter((write) => write.isNew)
        .map((write) => ({
          ...write.values,
          tenantId: scope.tenantId,
          agentCode: write.code,
          nameNorm: normalizeName(write.values.name!),
          ancestors: [],
          depth: 0,
          managerFixed: false,
          updatedByImportId: importId,
          lastSeenAt: now,
        })),
    );
    await updateAgents(
      db,
      scope.tenantId,
      plan.writes
        .filter((write) => !write.isNew)
        .map((write) => ({
          ...write.values,
          agentCode: write.code,
          ...(write.values.name && {
            nameNorm: normalizeName(write.values.name),
          }),
          ...Object.fromEntries(write.cleared.map((field) => [field, null])),
          updatedByImportId: importId,
        })),
    );
    await markAgentsSeen(db, scope.tenantId, plan.seen, now);
  }
}
