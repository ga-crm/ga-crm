import { In } from 'typeorm';
import type {
  DeepPartial,
  EntityManager,
  QueryDeepPartialEntity,
} from 'typeorm';
import type { Scope } from '../../../common/rbac.js';
import { and, sql } from '../../../core/persistence/fragment.js';
import { Client, Policy } from '../shared/client.entities.js';
import type { Application } from '../shared/client.entities.js';
import { applicationQuery } from '../shared/client.queries.js';
import type { Reach } from '../shared/client.queries.js';

/** These clients of the GA. */
export function clientsByIds(
  db: EntityManager,
  scope: Scope,
  ids: string[],
): Promise<Client[]> {
  return db
    .getRepository(Client)
    .findBy({ tenantId: scope.tenantId, id: In(ids) });
}

export async function insertClient(
  db: EntityManager,
  values: DeepPartial<Client>,
): Promise<void> {
  const clients = db.getRepository(Client);
  await clients.insert(clients.create(values));
}

export async function updateClientRow(
  db: EntityManager,
  id: string,
  values: QueryDeepPartialEntity<Client>,
): Promise<void> {
  await db.getRepository(Client).update({ id }, values);
}

/** MAN-6: a new name reaches the policies the client holds or is the main insured of. */
export async function renameOnPolicies(
  db: EntityManager,
  scope: Scope,
  clientId: string,
  name: string,
  nameNorm: string,
): Promise<void> {
  await db
    .getRepository(Policy)
    .update(
      { tenantId: scope.tenantId, holderClientId: clientId },
      { holderName: name, holderNameNorm: nameNorm },
    );
  await db
    .getRepository(Policy)
    .update(
      { tenantId: scope.tenantId, insuredClientId: clientId },
      { insuredName: name, insuredNameNorm: nameNorm },
    );
}

/** CUS-13: the client's applications this reach sees, newest first. */
export function clientApplications(
  db: EntityManager,
  scope: Scope,
  reach: Reach,
  clientId: string,
): Promise<Application[]> {
  return applicationQuery(
    db,
    scope,
    and(
      sql`a.client_id = ${clientId}`,
      !reach.all && sql`a.agent_code = ANY(${reach.codes}::text[])`,
    ),
  )
    .orderBy('a.createdDate', 'DESC')
    .getMany();
}
