import type {
  DeepPartial,
  EntityManager,
  QueryDeepPartialEntity,
} from 'typeorm';
import type { Scope } from '../../../common/rbac.js';
import { and, sql } from '../../../core/persistence/fragment.js';
import { Policy } from '../shared/client.entities.js';
import {
  policiesNaming,
  policiesSeen,
  policyQuery,
} from '../shared/client.queries.js';
import type { Reach } from '../shared/client.queries.js';

/** The policy with this number, locked for the change. */
export function lockPolicyNo(
  db: EntityManager,
  scope: Scope,
  policyNo: string,
): Promise<Policy | null> {
  return policyQuery(db, scope, sql`p.policy_no = ${policyNo}`)
    .setLock('pessimistic_write')
    .getOne();
}

/** POL-4: a policy of the client on screen, locked for the change. */
export function lockClientPolicy(
  db: EntityManager,
  scope: Scope,
  clientId: string,
  policyNo: string,
): Promise<Policy | null> {
  return policyQuery(
    db,
    scope,
    and(sql`p.policy_no = ${policyNo}`, policiesNaming([clientId])),
  )
    .setLock('pessimistic_write')
    .getOne();
}

/** POL-2: whether the GA has a policy with this number. */
export function policyNoTaken(
  db: EntityManager,
  scope: Scope,
  policyNo: string,
): Promise<boolean> {
  return db
    .getRepository(Policy)
    .existsBy({ tenantId: scope.tenantId, policyNo });
}

export async function insertPolicyRow(
  db: EntityManager,
  values: DeepPartial<Policy>,
): Promise<void> {
  const policies = db.getRepository(Policy);
  await policies.insert(policies.create(values));
}

export async function updatePolicyRow(
  db: EntityManager,
  id: string,
  values: QueryDeepPartialEntity<Policy>,
): Promise<void> {
  await db.getRepository(Policy).update({ id }, values);
}

export async function deletePolicyRow(
  db: EntityManager,
  scope: Scope,
  id: string,
): Promise<void> {
  await db.getRepository(Policy).delete({ id, tenantId: scope.tenantId });
}

/**
 * TENANT-5 + CUS-8: the policies this reach sees that carry a product, newest first, at most
 * 200.
 */
export function policiesWithProduct(
  db: EntityManager,
  scope: Scope,
  reach: Reach,
  code: string,
): Promise<Policy[]> {
  return policyQuery(
    db,
    scope,
    and(
      sql`p.products @> ${JSON.stringify([{ productCode: code }])}::jsonb`,
      policiesSeen(reach),
    ),
  )
    .orderBy('p.effectiveDate', 'DESC', 'NULLS LAST')
    .addOrderBy('p.policyNo', 'ASC')
    .take(200)
    .getMany();
}
