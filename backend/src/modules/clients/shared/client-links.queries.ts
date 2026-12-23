import type { EntityManager } from 'typeorm';
import type { Scope } from '../../../common/rbac.js';
import { sql } from '../../../core/persistence/fragment.js';
import { Client } from './client.entities.js';
import type { AgentLink } from './client.entities.js';
import {
  applicationQuery,
  clientQuery,
  policiesNaming,
  policyQuery,
} from './client.queries.js';

/** CUS-4: the stored links of these clients. */
export function clientLinks(
  db: EntityManager,
  scope: Scope,
  ids: readonly string[],
) {
  return clientQuery(db, scope, sql`c.id = ANY(${ids}::uuid[])`)
    .select(['c.id', 'c.agentLinks'])
    .getMany();
}

/** CUS-4: the agents and people of every policy naming these clients. */
export function policyLinks(
  db: EntityManager,
  scope: Scope,
  ids: readonly string[],
) {
  return policyQuery(db, scope, policiesNaming(ids))
    .select(['p.id', 'p.currentAgentCodes', 'p.clients'])
    .getMany();
}

/** CUS-4: the agent of every application of these clients. */
export function applicationLinks(
  db: EntityManager,
  scope: Scope,
  ids: readonly string[],
) {
  return applicationQuery(db, scope, sql`a.client_id = ANY(${ids}::uuid[])`)
    .select(['a.id', 'a.clientId', 'a.agentCode'])
    .getMany();
}

/** CUS-4: a client's links and who sees and owns it, as worked out again. */
export async function saveClientLinks(
  db: EntityManager,
  clientId: string,
  derived: {
    agentLinks: AgentLink[];
    visibleAgentCodes: string[];
    ownerAgentCodes: string[];
  },
): Promise<void> {
  await db.getRepository(Client).update({ id: clientId }, derived);
}

/** Only the links; `recomputeLinks` works out who sees and owns the client from them. */
export async function saveAgentLinks(
  db: EntityManager,
  clientId: string,
  agentLinks: AgentLink[],
): Promise<void> {
  await db.getRepository(Client).update({ id: clientId }, { agentLinks });
}
