import type { EntityManager } from 'typeorm';
import { rowsOf } from '../../../core/persistence/sql.js';

/**
 * Slice 7f: the records the assistant's own work starts from. They run on the GA's connection
 * rather than as `crm_ai`, which may read neither `leads.assigned_at` nor `policies`; they return
 * ids and dates only, and what the assistant then reads about each record goes through the CRM
 * tools and `AiDb` with the person's own reach (docs/kien-truc-backend.md, section 6.3).
 */

/** Leads given to this agent since `since`, newest first. */
export function recentlyAssignedLeads(
  db: EntityManager,
  tenantId: string,
  agentCode: string,
  since: Date,
  limit: number,
): Promise<{ id: string; assignedAt: Date }[]> {
  return rowsOf<{ id: string; assignedAt: Date }>(
    db,
    `SELECT id, assigned_at AS "assignedAt" FROM leads
      WHERE tenant_id = $1 AND assigned_agent_code = $2 AND assigned_at >= $3
        AND deleted_at IS NULL AND erased_at IS NULL
      ORDER BY assigned_at DESC LIMIT ${limit}`,
    [tenantId, agentCode, since],
  );
}

/** Policy holders of this agent whose policy turns a year older today (`today` is YYYY-MM-DD). */
export function policyAnniversaries(
  db: EntityManager,
  tenantId: string,
  agentCode: string,
  today: string,
  limit: number,
): Promise<{ clientId: string }[]> {
  return rowsOf<{ clientId: string }>(
    db,
    `SELECT DISTINCT holder_client_id AS "clientId" FROM policies
      WHERE tenant_id = $1 AND current_agent_codes @> ARRAY[$2]::text[]
        AND holder_client_id IS NOT NULL
        AND to_char(effective_date, 'MM-DD') = $3 AND effective_date < $4::date
      LIMIT ${limit}`,
    [tenantId, agentCode, today.slice(5), today],
  );
}
