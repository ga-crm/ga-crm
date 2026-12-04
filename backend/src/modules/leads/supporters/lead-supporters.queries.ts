import type { EntityManager } from 'typeorm';
import type { Scope } from '../../../common/rbac.js';
import { rowsOf } from '../../../core/persistence/sql.js';
import { Lead } from '../shared/lead.entities.js';

/**
 * The supporters of a lead. Requests for a supporter are rows of the assignments module's table
 * (docs/kien-truc-backend.md, section 11), read and answered through assignments.api.ts.
 */

/** The lead's supporters, oldest first, with who added them. */
export function supporterRows(db: EntityManager, scope: Scope, leadId: string) {
  return rowsOf<{
    userId: string;
    name: string;
    agentCode: string | null;
    addedAt: Date;
    addedByName: string | null;
  }>(
    db,
    `SELECT s.user_id AS "userId", u.name, u.agent_code AS "agentCode", s.created_at AS "addedAt",
              a.name AS "addedByName"
         FROM lead_supporters s
         JOIN users u ON u.tenant_id = s.tenant_id AND u.id = s.user_id
         LEFT JOIN users a ON a.tenant_id = s.tenant_id AND a.id = s.added_by
        WHERE s.tenant_id = $1 AND s.lead_id = $2
        ORDER BY s.created_at, s.id`,
    [scope.tenantId, leadId],
  );
}

/** Adds a supporter; adding someone twice changes nothing (no row comes back). */
export function insertSupporter(
  db: EntityManager,
  scope: Scope,
  leadId: string,
  userId: string,
  addedBy: string,
): Promise<{ id: string }[]> {
  return rowsOf<{ id: string }>(
    db,
    `INSERT INTO lead_supporters (tenant_id, lead_id, user_id, added_by)
         VALUES ($1, $2, $3, $4)
         ON CONFLICT (tenant_id, lead_id, user_id) DO NOTHING RETURNING id`,
    [scope.tenantId, leadId, userId, addedBy],
  );
}

/** Whether this user supports the lead. */
export function supporting(
  db: EntityManager,
  scope: Scope,
  leadId: string,
  userId: string,
): Promise<{ found: number }[]> {
  return rowsOf<{ found: number }>(
    db,
    `SELECT 1 AS found FROM lead_supporters
            WHERE tenant_id = $1 AND lead_id = $2 AND user_id = $3`,
    [scope.tenantId, leadId, userId],
  );
}

/** Removes a supporter; returns their name, or nothing when they were not one. */
export function deleteSupporter(
  db: EntityManager,
  scope: Scope,
  leadId: string,
  userId: string,
): Promise<{ name: string }[]> {
  return rowsOf<{ name: string }>(
    db,
    `WITH gone AS (
           DELETE FROM lead_supporters
            WHERE tenant_id = $1 AND lead_id = $2 AND user_id = $3 RETURNING user_id)
         SELECT u.name FROM gone JOIN users u ON u.tenant_id = $1 AND u.id = gone.user_id`,
    [scope.tenantId, leadId, userId],
  );
}

/** The lead by id, live or not. */
export function findLeads(
  db: EntityManager,
  scope: Scope,
  id: string,
): Promise<Lead[]> {
  return db.getRepository(Lead).findBy({
    tenantId: scope.tenantId,
    id,
  });
}
