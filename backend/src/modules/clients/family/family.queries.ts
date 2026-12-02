import type { DeepPartial, EntityManager } from 'typeorm';
import type { Scope } from '../../../common/rbac.js';
import { and, or, sql } from '../../../core/persistence/fragment.js';
import { FamilyLink } from '../shared/client.entities.js';
import {
  clientQuery,
  clientsSeen,
  clientWithId,
} from '../shared/client.queries.js';
import type { Reach } from '../shared/client.queries.js';

/** FAM-1 (b) and (c): the relations the client is on either side of, oldest first. */
export function familyLinksOf(
  db: EntityManager,
  scope: Scope,
  clientId: string,
): Promise<FamilyLink[]> {
  return db
    .getRepository(FamilyLink)
    .createQueryBuilder('link')
    .where('link.tenantId = :tenantId', { tenantId: scope.tenantId })
    .andWhere('(link.clientId = :id OR link.relatedClientId = :id)', {
      id: clientId,
    })
    .orderBy('link.createdAt', 'ASC')
    .addOrderBy('link.id', 'ASC')
    .getMany();
}

/** FAM-2: the one record of a pair, from either side, locked for the change. */
export function lockPairLink(
  db: EntityManager,
  scope: Scope,
  clientId: string,
  relatedClientId: string,
): Promise<FamilyLink | null> {
  return db
    .getRepository(FamilyLink)
    .createQueryBuilder('link')
    .where('link.tenantId = :tenantId', { tenantId: scope.tenantId })
    .andWhere(
      `((link.clientId = :a AND link.relatedClientId = :b)
                OR (link.clientId = :b AND link.relatedClientId = :a))`,
      { a: clientId, b: relatedClientId },
    )
    .setLock('pessimistic_write')
    .getOne();
}

/** A relation the client is on either side of. */
export function clientLink(
  db: EntityManager,
  scope: Scope,
  clientId: string,
  id: string,
): Promise<FamilyLink | null> {
  return (
    db
      .getRepository(FamilyLink)
      .createQueryBuilder('link')
      .where('link.tenantId = :tenantId AND link.id = :id', {
        tenantId: scope.tenantId,
        id,
      })
      // Its own parameter name: TypeORM would let `:id` overwrite the link's id above
      .andWhere(
        '(link.clientId = :clientId OR link.relatedClientId = :clientId)',
        { clientId },
      )
      .getOne()
  );
}

export function saveFamilyLink(
  db: EntityManager,
  values: DeepPartial<FamilyLink>,
): Promise<FamilyLink> {
  const links = db.getRepository(FamilyLink);
  return links.save(links.create(values));
}

export async function updateFamilyLink(
  db: EntityManager,
  where: { id: string; tenantId?: string },
  patch: Partial<FamilyLink>,
): Promise<void> {
  await db.getRepository(FamilyLink).update(where, patch);
}

export async function deleteFamilyLink(
  db: EntityManager,
  where: { id: string; tenantId: string },
): Promise<void> {
  await db.getRepository(FamilyLink).delete(where);
}

/** FAM-3: whether this reach sees the related client. */
export function countSeenRelated(
  db: EntityManager,
  scope: Scope,
  reach: Reach,
  related: string,
): Promise<number> {
  return clientQuery(
    db,
    scope,
    and(clientWithId(related), clientsSeen(reach)),
  ).getCount();
}

/**
 * FAM-4: clients with this name other than the client: on the client's policies, or in scope
 * with this birth date.
 */
export function countNamedClients(
  db: EntityManager,
  scope: Scope,
  reach: Reach,
  input: {
    nameNorm: string;
    clientId: string;
    onPolicies: readonly string[];
    dob: string | null;
  },
): Promise<number> {
  return clientQuery(
    db,
    scope,
    and(
      sql`c.name_norm = ${input.nameNorm}`,
      sql`c.id <> ${input.clientId}`,
      or(
        sql`c.id = ANY(${[...input.onPolicies]}::uuid[])`,
        input.dob && and(sql`c.dob = ${input.dob}`, clientsSeen(reach)),
      ),
    ),
  ).getCount();
}
