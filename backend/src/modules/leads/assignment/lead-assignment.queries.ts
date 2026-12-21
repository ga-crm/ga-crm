import type { EntityManager, QueryDeepPartialEntity } from 'typeorm';
import type { Scope } from '../../../common/rbac.js';
import { rowsOf } from '../../../core/persistence/sql.js';
import { Lead } from '../shared/lead.entities.js';
import { careEverySql } from '../shared/lead-care-due.queries.js';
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
  // Decided 17/12/2026 (owner): days count from the latest of the last contact, the assignee's
  // last update of the lead's status and the assignment, so a lead just given to someone keeps it.
  // Decided 22/12/2026 (owner): a lead with a care cadence keeps it that much longer, so its agent
  // is always reminded before losing it
  return liveLeads(db, scope)
    .andWhere('lead.assignedAgentCode IS NOT NULL')
    .andWhere(
      "(lead.careStatus IS NULL OR lead.careStatus NOT IN ('WON', 'DROPPED', 'NOT_INTERESTED'))",
    )
    .andWhere(
      `GREATEST(lead.lastContactAt, lead.caredAt, lead.assignedAt)
         + make_interval(days => COALESCE(${careEverySql('lead')}, 0)) < :before`,
      { before },
    )
    .setLock('pessimistic_write')
    .getMany();
}

/**
 * Decided 20/12/2026 (owner): every lead marked "Chốt xịt" ends in the pool, so the morning round
 * returns any still held, whatever path marked it; `ids` narrows it to some leads.
 */
export function heldDroppedLeads(
  db: EntityManager,
  scope: Scope,
  ids?: string[],
): Promise<Lead[]> {
  const query = liveLeads(db, scope)
    .andWhere('lead.assignedAgentCode IS NOT NULL')
    .andWhere("lead.careStatus = 'DROPPED'");
  if (ids) query.andWhere('lead.id = ANY(:ids)', { ids });
  return query.setLock('pessimistic_write').getMany();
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

/**
 * Decided 10/12/2026 (owner): the unassigned leads an agent imported before their uploads went to
 * them. Only leads nobody has assigned or released since the import (no assignee history), whose
 * importer is an ACTIVE agent; the caller drops importers who run the GA (their roles belong to users).
 */
export function uploaderHandbackLeads(
  db: EntityManager,
  scope: Scope,
  ids?: string[],
): Promise<{ id: string; agent_code: string; importer: string }[]> {
  return rowsOf<{ id: string; agent_code: string; importer: string }>(
    db,
    `SELECT l.id, u.agent_code, u.id AS importer
       FROM leads l
       JOIN users u ON u.tenant_id = l.tenant_id AND u.id = l.created_by
      WHERE l.tenant_id = $1
        AND l.deleted_at IS NULL AND l.erased_at IS NULL
        AND l.origin = 'IMPORT'
        AND l.assigned_agent_code IS NULL AND l.released_at IS NULL
        AND u.agent_code IS NOT NULL AND u.status = 'ACTIVE'
        AND NOT EXISTS (SELECT 1 FROM lead_history h
                         WHERE h.tenant_id = $1 AND h.lead_id = l.id AND h.field = 'assignee')
        AND ($2::uuid[] IS NULL OR l.id = ANY($2::uuid[]))`,
    [scope.tenantId, ids ?? null],
  );
}
