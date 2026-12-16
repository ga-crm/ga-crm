import { IsNull, Not } from 'typeorm';
import type { EntityManager } from 'typeorm';
import { rowsOf } from '../../../core/persistence/sql.js';
import type { AgentRank } from '../shared/agent.constants.js';
import { Agent } from '../shared/agent.entities.js';

export function agentExists(
  db: EntityManager,
  tenantId: string,
  agentCode: string,
): Promise<boolean> {
  return db.getRepository(Agent).existsBy({ tenantId, agentCode });
}

/** An agent on the tree: one removed from it (decided 09/12/2026) manages nobody. */
export function agentWithCode(
  db: EntityManager,
  tenantId: string,
  agentCode: string,
): Promise<Agent | null> {
  return db
    .getRepository(Agent)
    .findOneBy({ tenantId, agentCode, removedAt: IsNull() });
}

/** Decided 09/12/2026: whether this code belongs to an agent removed from the tree. */
export function agentRemoved(
  db: EntityManager,
  tenantId: string,
  agentCode: string,
): Promise<boolean> {
  return db
    .getRepository(Agent)
    .existsBy({ tenantId, agentCode, removedAt: Not(IsNull()) });
}

export async function insertAgent(
  db: EntityManager,
  row: Partial<Agent>,
): Promise<void> {
  await db.getRepository(Agent).insert(row);
}

export async function updateAgent(
  db: EntityManager,
  id: string,
  patch: Partial<Agent>,
): Promise<void> {
  await db.getRepository(Agent).update({ id }, patch);
}

/** Locked: two changes to one agent's place in the tree must not interleave. */
export function lockedAgent(
  db: EntityManager,
  tenantId: string,
  code: string,
): Promise<Agent | null> {
  return db
    .getRepository(Agent)
    .createQueryBuilder('agent')
    .where(
      'agent.tenantId = :tenantId AND agent.agentCode = :code AND agent.removedAt IS NULL',
      { tenantId, code },
    )
    .setLock('pessimistic_write')
    .getOne();
}

/** Whether the GA has an agent of one of these ranks. */
export function hasAgentOfRank(
  db: EntityManager,
  tenantId: string,
  ranks: readonly AgentRank[],
): Promise<boolean> {
  return db
    .getRepository(Agent)
    .createQueryBuilder('agent')
    .where('agent.tenantId = :tenantId', { tenantId })
    .andWhere('agent.rank IN (:...above)', { above: ranks })
    .getExists();
}

/** Decided 16/12/2026: the ranks of the agents this agent manages directly, on the tree. */
export async function reportRanks(
  db: EntityManager,
  tenantId: string,
  managerCode: string,
): Promise<AgentRank[]> {
  const reports = await db.getRepository(Agent).find({
    select: { rank: true },
    where: { tenantId, managerCode, removedAt: IsNull() },
  });
  return reports.map((agent) => agent.rank);
}

/** Whether any agent of the GA is on the tree (removed ones are not). */
export function anyAgentOnTree(
  db: EntityManager,
  tenantId: string,
): Promise<boolean> {
  return db.getRepository(Agent).existsBy({ tenantId, removedAt: IsNull() });
}

/**
 * Decided 13/12/2026 (owner): an account's new code takes its agent's place on the tree, its team
 * following it. Returns whether an agent on the tree had the old code.
 */
export async function recodeAgent(
  db: EntityManager,
  tenantId: string,
  from: string,
  to: string,
): Promise<boolean> {
  const moved = await rowsOf<{ id: string }>(
    db,
    `UPDATE agents SET agent_code = $3, updated_at = now()
      WHERE tenant_id = $1 AND agent_code = $2 AND removed_at IS NULL RETURNING id`,
    [tenantId, from, to],
  );
  if (moved.length === 0) return false;
  await db.query(
    `UPDATE agents SET manager_code = $3 WHERE tenant_id = $1 AND manager_code = $2`,
    [tenantId, from, to],
  );
  return true;
}
