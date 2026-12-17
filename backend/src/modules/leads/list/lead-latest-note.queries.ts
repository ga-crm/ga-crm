import type { EntityManager } from 'typeorm';
import { rowsOf } from '../../../core/persistence/sql.js';

export interface LatestNote {
  leadId: string;
  type: string;
  outcome: string | null;
  result: string | null;
  note: string;
  occurredAt: Date;
}

/**
 * Decided 17/12/2026 (owner): the "Tiến độ" column shows each lead's latest note or contact, as
 * the top of its notes on the lead page. One row per lead.
 */
export function latestNotes(
  db: EntityManager,
  tenantId: string,
  leadIds: string[],
): Promise<LatestNote[]> {
  if (leadIds.length === 0) return Promise.resolve([]);
  return rowsOf<LatestNote>(
    db,
    `SELECT DISTINCT ON (lead_id) lead_id AS "leadId", type, outcome, result, note, occurred_at AS "occurredAt"
       FROM interactions
      WHERE tenant_id = $1 AND lead_id = ANY($2::uuid[])
      ORDER BY lead_id, occurred_at DESC, id DESC`,
    [tenantId, leadIds],
  );
}
