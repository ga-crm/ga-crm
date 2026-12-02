import type { EntityManager } from 'typeorm';
import type { Scope } from '../../../common/rbac.js';
import { rowsOf } from '../../../core/persistence/sql.js';
import { Lead } from '../shared/lead.entities.js';

/**
 * The link between a lead and the client it became (LEAD-32 to LEAD-34) is written on the lead.
 * The clients module, which links and unlinks, reads and writes it through these functions of
 * leads.api.ts (docs/kien-truc-backend.md, section 6.3); the field writes go through `updateLead`
 * and `insertHistory`.
 */

/** CUS-4: the clients linked to these leads. */
export function linkedClientIds(
  db: EntityManager,
  scope: Scope,
  leadIds: readonly string[],
): Promise<{ client_id: string }[]> {
  return rowsOf<{ client_id: string }>(
    db,
    `SELECT client_id FROM leads
          WHERE tenant_id = $1 AND id = ANY($2::uuid[]) AND link_status = 'CONFIRMED'`,
    [scope.tenantId, leadIds],
  );
}

/** LEAD-32: another lead already linked to the client. */
export function otherLinkedLead(
  db: EntityManager,
  scope: Scope,
  clientId: string,
  leadId: string,
): Promise<{ id: string }[]> {
  return rowsOf<{ id: string }>(
    db,
    `SELECT id FROM leads WHERE tenant_id = $1 AND client_id = $2
              AND link_status = 'CONFIRMED' AND id <> $3`,
    [scope.tenantId, clientId, leadId],
  );
}

/** LEAD-33: the linked leads a Success import may move on. */
export function leadsToAdvance(
  db: EntityManager,
  scope: Scope,
): Promise<Lead[]> {
  return db
    .getRepository(Lead)
    .createQueryBuilder('lead')
    .where(
      `lead.tenantId = :tenantId AND lead.linkStatus = 'CONFIRMED' AND lead.stage NOT IN ('ISSUED', 'LOST') AND lead.deletedAt IS NULL`,
      { tenantId: scope.tenantId },
    )
    .getMany();
}

/** LEAD-34: the lead the client came from. */
export function linkedLeadOf(
  db: EntityManager,
  scope: Scope,
  clientId: string,
): Promise<Lead | null> {
  return db.getRepository(Lead).findOneBy({
    tenantId: scope.tenantId,
    clientId,
    linkStatus: 'CONFIRMED',
  });
}
