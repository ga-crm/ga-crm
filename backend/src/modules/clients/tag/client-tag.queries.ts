import type { EntityManager } from 'typeorm';
import type { Scope } from '../../../common/rbac.js';
import { and, sql } from '../../../core/persistence/fragment.js';
import type { Sql } from '../../../core/persistence/fragment.js';
import type { Client } from '../shared/client.entities.js';
import { clientQuery, clientsSeen } from '../shared/client.queries.js';
import type { Reach } from '../shared/client.queries.js';

/** CUS-5: the clients this reach sees that match, by name. */
export function taggableClients(
  db: EntityManager,
  scope: Scope,
  reach: Reach,
  where: Sql | null,
  limit: number,
): Promise<Client[]> {
  return clientQuery(db, scope, and(clientsSeen(reach), where))
    .orderBy('c.nameNorm', 'ASC')
    .addOrderBy('c.id', 'ASC')
    .take(limit)
    .getMany();
}

/** Clients (alias `c`) with these ids. */
export const clientsWithIds = (ids: readonly string[]): Sql =>
  sql`c.id = ANY(${[...ids]}::uuid[])`;
