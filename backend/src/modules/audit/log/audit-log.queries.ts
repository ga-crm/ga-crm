import type { EntityManager, QueryDeepPartialEntity } from 'typeorm';
import { AuditEvent } from '../shared/audit.entities.js';

/**
 * AUD-1: takes the head of a chain (a tenant, or 'platform') and returns its last hash. The row
 * stays locked until the transaction ends, so writers of one chain queue.
 */
export async function takeChain(
  db: EntityManager,
  chainId: string,
): Promise<string | null> {
  const [chain] = (await db.query(
    `INSERT INTO audit_chains (id) VALUES ($1)
     ON CONFLICT (id) DO UPDATE SET touched_at = now()
     RETURNING last_hash`,
    [chainId],
  )) as { last_hash: string | null }[];
  return chain.last_hash;
}

export async function insertEvent(
  db: EntityManager,
  values: QueryDeepPartialEntity<AuditEvent>,
): Promise<void> {
  await db
    .createQueryBuilder()
    .insert()
    .into(AuditEvent)
    .values(values)
    .updateEntity(false)
    .execute();
}

export async function setChainHead(
  db: EntityManager,
  chainId: string,
  hash: string,
): Promise<void> {
  await db.query(`UPDATE audit_chains SET last_hash = $2 WHERE id = $1`, [
    chainId,
    hash,
  ]);
}

/** USER-14: whether the audit log holds anything this user of the GA did. */
export async function hasActed(
  db: EntityManager,
  tenantId: string,
  userId: string,
): Promise<boolean> {
  const [row] = (await db.query(
    `SELECT EXISTS (SELECT 1 FROM audit_events WHERE tenant_id = $1 AND user_id = $2) AS acted`,
    [tenantId, userId],
  )) as { acted: boolean }[];
  return row.acted;
}
