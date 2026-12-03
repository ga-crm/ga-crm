import type { EntityManager } from 'typeorm';
import type { AgentRank } from '../shared/agent.constants.js';
import { Agent } from '../shared/agent.entities.js';

export function agentExists(
  db: EntityManager,
  tenantId: string,
  agentCode: string,
): Promise<boolean> {
  return db.getRepository(Agent).existsBy({ tenantId, agentCode });
}

export function agentWithCode(
  db: EntityManager,
  tenantId: string,
  agentCode: string,
): Promise<Agent | null> {
  return db.getRepository(Agent).findOneBy({ tenantId, agentCode });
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
    .where('agent.tenantId = :tenantId AND agent.agentCode = :code', {
      tenantId,
      code,
    })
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
