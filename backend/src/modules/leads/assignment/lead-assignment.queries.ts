import type { EntityManager, QueryDeepPartialEntity } from 'typeorm';
import type { Scope } from '../../../common/rbac.js';
import { rowsOf } from '../../../core/persistence/sql.js';
import { Lead } from '../shared/lead.entities.js';
import { liveLeads } from '../shared/lead.queries.js';

/** Live leads by id, locked so two managers assigning the same leads cannot interleave. */
export function lockLeads(
  db: EntityManager,
  scope: Scope,
  ids: string[],
): Promise<Lead[]> {
  return liveLeads(db, scope)
    .andWhere('lead.id = ANY(:ids)', { ids })
    .setLock('pessimistic_write')
    .getMany();
}

/** LEAD-22: the same change to many leads, in one statement. */
export async function updateLeads(
  db: EntityManager,
  scope: Scope,
  ids: string[],
  values: QueryDeepPartialEntity<Lead>,
): Promise<void> {
  await db
    .createQueryBuilder()
    .update(Lead)
    .set(values)
    .where('tenant_id = :tenantId AND id = ANY(:ids)', {
      tenantId: scope.tenantId,
      ids,
    })
    .execute();
}

/** LEAD-23: how many open leads each of these agents holds. */
export function openLeadCounts(
  db: EntityManager,
  scope: Scope,
  agentCodes: string[],
): Promise<{ code: string; open: number }[]> {
  return rowsOf<{ code: string; open: number }>(
    db,
    `SELECT assigned_agent_code AS code, count(*)::int AS open FROM leads
          WHERE tenant_id = $1 AND deleted_at IS NULL
            AND assigned_agent_code = ANY($2::text[])
            AND (care_status IS NULL OR care_status NOT IN ('WON', 'DROPPED', 'NOT_INTERESTED'))
          GROUP BY assigned_agent_code`,
    [scope.tenantId, agentCodes],
  );
}

/**
 * Decided 27/11/2026: assigned leads still open (no care status, or "Đang chăm sóc") with no
 * contact since `before` (since their last contact, or since they were assigned), locked.
 */
export function idleLeads(
  db: EntityManager,
  scope: Scope,
  before: Date,
): Promise<Lead[]> {
  return liveLeads(db, scope)
    .andWhere('lead.assignedAgentCode IS NOT NULL')
    .andWhere(
      "(lead.careStatus IS NULL OR lead.careStatus NOT IN ('WON', 'DROPPED', 'NOT_INTERESTED'))",
    )
    .andWhere('coalesce(lead.lastContactAt, lead.assignedAt) < :before', {
      before,
    })
    .setLock('pessimistic_write')
    .getMany();
}

/** Every lead of an agent, those in the bin included (a restore must not bring back their code). */
export function leadsOfAgent(
  db: EntityManager,
  scope: Scope,
  code: string,
  lock = false,
): Promise<{ id: string }[]> {
  return rowsOf<{ id: string }>(
    db,
    `SELECT id FROM leads WHERE tenant_id = $1 AND assigned_agent_code = $2 AND erased_at IS NULL
      ${lock ? 'FOR UPDATE' : ''}`,
    [scope.tenantId, code],
  );
}
