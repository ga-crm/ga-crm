import type { EntityManager } from 'typeorm';
import { rowsOf } from '../../../core/persistence/sql.js';
import { IN_USE } from '../shared/report.constants.js';

/** R8: leads whose assignee changed in the period. */
export function reassignedLeads(
  db: EntityManager,
  tenantId: string,
  start: Date,
  end: Date,
): Promise<
  {
    id: string;
    agentCode: string | null;
    assignedAt: Date | null;
    createdAt: Date;
  }[]
> {
  return rowsOf<{
    id: string;
    agentCode: string | null;
    assignedAt: Date | null;
    createdAt: Date;
  }>(
    db,
    `SELECT l.id, l.assigned_agent_code AS "agentCode", l.assigned_at AS "assignedAt",
            l.created_at AS "createdAt"
       FROM leads l
      WHERE l.tenant_id = $1 AND ${IN_USE}
        AND EXISTS (SELECT 1 FROM lead_history h
                     WHERE h.tenant_id = l.tenant_id AND h.lead_id = l.id AND h.field = 'assignee'
                       AND h.changed_at >= $2 AND h.changed_at < $3)`,
    [tenantId, start, end],
  );
}

/** R8: every change of assignee of these leads. */
export function assigneeChanges(
  db: EntityManager,
  tenantId: string,
  ids: string[],
): Promise<
  {
    leadId: string;
    oldValue: string | null;
    newValue: string | null;
    changedAt: Date;
  }[]
> {
  return rowsOf<{
    leadId: string;
    oldValue: string | null;
    newValue: string | null;
    changedAt: Date;
  }>(
    db,
    `SELECT lead_id AS "leadId", old_value AS "oldValue", new_value AS "newValue",
            changed_at AS "changedAt"
       FROM lead_history
      WHERE tenant_id = $1 AND field = 'assignee' AND lead_id = ANY($2::uuid[])`,
    [tenantId, ids],
  );
}

/** R8 (LEAD-28): the contacts made on these leads. */
export function leadContacts(
  db: EntityManager,
  tenantId: string,
  ids: string[],
): Promise<{ leadId: string; agentCode: string | null; occurredAt: Date }[]> {
  return rowsOf<{
    leadId: string;
    agentCode: string | null;
    occurredAt: Date;
  }>(
    db,
    `SELECT lead_id AS "leadId", agent_code AS "agentCode", occurred_at AS "occurredAt"
       FROM interactions
      WHERE tenant_id = $1 AND lead_id = ANY($2::uuid[])
        AND type IN ('CALL', 'ZALO', 'MEETING')`,
    [tenantId, ids],
  );
}
