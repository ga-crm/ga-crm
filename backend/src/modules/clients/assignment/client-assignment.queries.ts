import type { EntityManager } from 'typeorm';
import type { Scope } from '../../../common/rbac.js';
import { and, sql } from '../../../core/persistence/fragment.js';
import { Client } from '../shared/client.entities.js';
import type { AgentLink } from '../shared/client.entities.js';
import { clientQuery, clientsSeen } from '../shared/client.queries.js';
import type { Reach } from '../shared/client.queries.js';

/** ASG-7: the clients this reach sees among these ids, locked for the change. */
export function lockSeenClients(
  db: EntityManager,
  scope: Scope,
  reach: Reach,
  ids: readonly string[],
): Promise<Client[]> {
  return clientQuery(
    db,
    scope,
    and(sql`c.id = ANY(${ids}::uuid[])`, clientsSeen(reach)),
  )
    .setLock('pessimistic_write')
    .getMany();
}

/** ASG-2: the client's stored links, with the hand-made one replaced. */
export async function setAgentLinks(
  db: EntityManager,
  clientId: string,
  agentLinks: AgentLink[],
  now: Date,
): Promise<void> {
  await db
    .getRepository(Client)
    .update({ id: clientId }, { agentLinks, updatedAt: now });
}
