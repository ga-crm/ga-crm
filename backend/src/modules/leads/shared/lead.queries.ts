import { In } from 'typeorm';
import type {
  EntityManager,
  QueryDeepPartialEntity,
  SelectQueryBuilder,
} from 'typeorm';
import type { Scope } from '../../../common/rbac.js';
import { rowsOf } from '../../../core/persistence/sql.js';
import { Lead, LeadHistory, LeadSupporter } from './lead.entities.js';

/**
 * Decided 26/11/2026: the viewer (`:supporterId`) is one of the lead's supporters. Part of LEAD-6,
 * so every list, board and count that asks `visible` includes the leads a person supports.
 */
export const SUPPORTED_BY_VIEWER = `EXISTS (SELECT 1 FROM lead_supporters supporter
  WHERE supporter.tenant_id = lead.tenantId AND supporter.lead_id = lead.id
    AND supporter.user_id = :supporterId)`;

/** Live leads of the tenant: not in the bin (LEAD-40) and not erased (PDP-6). */
export function liveLeads(
  db: EntityManager,
  scope: Scope,
): SelectQueryBuilder<Lead> {
  return db
    .getRepository(Lead)
    .createQueryBuilder('lead')
    .where(
      'lead.tenantId = :tenantId AND lead.deletedAt IS NULL AND lead.erasedAt IS NULL',
      { tenantId: scope.tenantId },
    );
}

/**
 * LEAD-6: limits a lead query to the agent codes a person sees (`codes`, null for the whole GA).
 * `reachOnly` leaves out the leads the person only supports.
 */
export function withinView(
  builder: SelectQueryBuilder<Lead>,
  codes: string[] | null,
  viewerId: string,
  reachOnly?: boolean,
): SelectQueryBuilder<Lead> {
  if (codes === null) return builder;
  // "Select all" is for assigning, and a lead one only supports is not theirs to move
  if (reachOnly)
    return builder.andWhere('lead.assignedAgentCode = ANY(:visibleCodes)', {
      visibleCodes: codes,
    });
  // Decided 26/11/2026: a supporter also sees the lead, with its phone masked (`phoneFor`)
  return codes === null
    ? builder
    : builder.andWhere(
        `(lead.assignedAgentCode = ANY(:visibleCodes) OR ${SUPPORTED_BY_VIEWER})`,
        { visibleCodes: codes, supporterId: viewerId },
      );
}

/** The lead with this id among those a query finds, if any. */
export function leadWithId(
  builder: SelectQueryBuilder<Lead>,
  id: string,
): Promise<Lead | null> {
  return builder.andWhere('lead.id = :id', { id }).getOne();
}

/** Decided 26/11/2026: the leads among these that this user supports. */
export async function supportedLeadIds(
  db: EntityManager,
  userId: string,
  leadIds: string[],
): Promise<Set<string>> {
  if (leadIds.length === 0) return new Set();
  const rows = await db.getRepository(LeadSupporter).find({
    where: { userId, leadId: In(leadIds) },
    select: { leadId: true },
  });
  return new Set(rows.map((row) => row.leadId));
}

/** LEAD-1: the lead of the tenant that already has this phone, live or not. */
export async function phoneHolder(
  db: EntityManager,
  tenantId: string,
  phone: string,
): Promise<{ id: string; assigned_agent_code: string | null } | undefined> {
  const [existing] = await rowsOf<{
    id: string;
    assigned_agent_code: string | null;
  }>(
    db,
    `SELECT id, assigned_agent_code FROM leads WHERE tenant_id = $1 AND phone = $2`,
    [tenantId, phone],
  );
  return existing;
}

/** Writes these fields of one lead. */
export async function updateLead(
  db: EntityManager,
  where: { id: string; tenantId: string },
  values: QueryDeepPartialEntity<Lead>,
): Promise<void> {
  await db.getRepository(Lead).update(where, values);
}

/** LEAD-20: rows of the lead's history. */
export async function insertHistory(
  db: EntityManager,
  rows:
    QueryDeepPartialEntity<LeadHistory> | QueryDeepPartialEntity<LeadHistory>[],
): Promise<void> {
  await db.getRepository(LeadHistory).insert(rows);
}
