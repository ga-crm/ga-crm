import type { EntityManager } from 'typeorm';
import { rowsOf } from '../../../core/persistence/sql.js';
import { Application, Client, Policy } from '../shared/client.entities.js';

/*
 * The stored clients, policies and applications a Success file names, for the imports module's
 * planning through clients.api.ts (docs/kien-truc-backend.md, section 6.3).
 */

/** The stored records of one kind whose key is among `values`. */
export function storedByKey<T extends object>(
  db: EntityManager,
  tenantId: string,
  target: new () => T,
  alias: string,
  key: string,
  values: string[],
): Promise<T[]> {
  return db
    .getRepository(target)
    .createQueryBuilder(alias)
    .where(`${alias}.tenantId = :tenantId AND ${alias}.${key} = ANY(:values)`, {
      tenantId,
      values,
    })
    .getMany();
}

export const storedPolicies = (
  db: EntityManager,
  tenantId: string,
  policyNos: string[],
) => storedByKey(db, tenantId, Policy, 'p', 'policyNo', policyNos);

export const storedApplications = (
  db: EntityManager,
  tenantId: string,
  applicationNos: string[],
) =>
  storedByKey(db, tenantId, Application, 'a', 'applicationNo', applicationNos);

/** The Success code of each of these clients, null for one added by hand. */
export function successCodesOf(
  db: EntityManager,
  tenantId: string,
  ids: string[],
): Promise<{ id: string; success_code: string | null }[]> {
  return rowsOf<{ id: string; success_code: string | null }>(
    db,
    `SELECT id, success_code FROM clients WHERE tenant_id = $1 AND id = ANY($2::uuid[])`,
    [tenantId, ids],
  );
}

/** Which of these Success codes a stored client already has. */
export async function knownSuccessCodes(
  db: EntityManager,
  tenantId: string,
  codes: string[],
): Promise<string[]> {
  return (
    await rowsOf<{ success_code: string }>(
      db,
      `SELECT success_code FROM clients WHERE tenant_id = $1 AND success_code = ANY($2::text[])`,
      [tenantId, codes],
    )
  ).map((row) => row.success_code);
}

/** The clients the file names by Success code, and those it gives a code (MAN-8). */
export function clientsByCodeOrId(
  db: EntityManager,
  tenantId: string,
  codes: string[],
  ids: string[],
): Promise<Client[]> {
  return db
    .getRepository(Client)
    .createQueryBuilder('c')
    .where(
      'c.tenantId = :tenantId AND (c.successCode = ANY(:codes) OR c.id = ANY(CAST(:ids AS uuid[])))',
      { tenantId, codes, ids },
    )
    .getMany();
}
