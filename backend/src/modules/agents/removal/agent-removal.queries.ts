import type { EntityManager } from 'typeorm';
import { rowsOf } from '../../../core/persistence/sql.js';

/** The agents right below this one on the tree (AGT-3: the last ancestor is the direct manager). */
export function directReports(
  db: EntityManager,
  tenantId: string,
  code: string,
): Promise<{ agent_code: string; name: string }[]> {
  return rowsOf<{ agent_code: string; name: string }>(
    db,
    `SELECT agent_code, name FROM agents
      WHERE tenant_id = $1 AND removed_at IS NULL AND ancestors[cardinality(ancestors)] = $2
      ORDER BY agent_code`,
    [tenantId, code],
  );
}

/** AGT-5: the team moves up under the removed agent's manager, a link later imports keep. */
export async function moveReports(
  db: EntityManager,
  tenantId: string,
  codes: string[],
  managerCode: string | null,
): Promise<void> {
  if (codes.length === 0) return;
  await db.query(
    `UPDATE agents SET manager_code = $3, manager_fixed = true, updated_at = now()
      WHERE tenant_id = $1 AND agent_code = ANY($2::text[])`,
    [tenantId, codes, managerCode],
  );
}

/** Decided 09/12/2026: the agent leaves the tree, stopped, and stays for history (AGT-1, DATA-8). */
export async function markRemoved(
  db: EntityManager,
  tenantId: string,
  code: string,
  values: { stopped: string; endDate: string; removedBy: string; now: Date },
): Promise<void> {
  await db.query(
    `UPDATE agents SET status = $3, end_date = coalesce(end_date, $4::date), manager_fixed = true,
            removed_at = $6, removed_by = $5, updated_at = $6
      WHERE tenant_id = $1 AND agent_code = $2`,
    [
      tenantId,
      code,
      values.stopped,
      values.endDate,
      values.removedBy,
      values.now,
    ],
  );
}
