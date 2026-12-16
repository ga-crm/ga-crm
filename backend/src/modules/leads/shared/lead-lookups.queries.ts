import type { EntityManager } from 'typeorm';
import type { Scope } from '../../../common/rbac.js';
import { rowsOf } from '../../../core/persistence/sql.js';

/**
 * Reads of `leads` that other modules ask for through leads.api.ts (docs/kien-truc-backend.md,
 * section 6.3): names and owners of the leads tasks belong to, appointments, today's new leads, the
 * reminders' due and closing leads (work); the leads requests name (assignments, through
 * AssignmentAppliersService); the assignees of the leads linked to clients (clients).
 */

/** Leads in neither the bin (LEAD-40) nor erased (PDP-6), over alias `l`. */
const LIVE_LEAD = `l.deleted_at IS NULL AND l.erased_at IS NULL`;
/** The same, without an alias. */
const LIVE = `deleted_at IS NULL AND erased_at IS NULL`;

/** The leads of a list of tasks: name, and who works them (TASK-2). */
export function taskLeads(
  db: EntityManager,
  tenantId: string,
  ids: string[],
): Promise<
  { id: string; fullName: string; assignedAgentCode: string | null }[]
> {
  return rowsOf<{
    id: string;
    fullName: string;
    assignedAgentCode: string | null;
  }>(
    db,
    `SELECT id, full_name AS "fullName", assigned_agent_code AS "assignedAgentCode"
             FROM leads WHERE tenant_id = $1 AND id = ANY($2::uuid[])`,
    [tenantId, ids],
  );
}

/** TASK-6: lead names for the calendar feed. */
export function leadNamesByIds(
  db: EntityManager,
  tenantId: string,
  ids: string[],
): Promise<{ id: string; fullName: string }[]> {
  return rowsOf<{ id: string; fullName: string }>(
    db,
    `SELECT id, full_name AS "fullName" FROM leads
                WHERE tenant_id = $1 AND id = ANY($2::uuid[])`,
    [tenantId, ids],
  );
}

/** Section 16.2: the live leads that came in on a day. */
export async function newLeadsOn(
  db: EntityManager,
  tenantId: string,
  day: string,
): Promise<number> {
  const [row] = await rowsOf<{ n: number }>(
    db,
    `SELECT count(*)::int AS n FROM leads l
            WHERE l.tenant_id = $1 AND l.lead_date = $2 AND ${LIVE_LEAD}`,
    [tenantId, day],
  );
  return row.n;
}

/** TASK-6: an agent's appointments between two instants (LEAD-31 at APPOINTMENT). */
export function appointmentsBetween(
  db: EntityManager,
  tenantId: string,
  agentCode: string,
  start: Date,
  end: Date,
): Promise<{ id: string; fullName: string; nextActionAt: Date }[]> {
  return rowsOf<{ id: string; fullName: string; nextActionAt: Date }>(
    db,
    `SELECT l.id, l.full_name AS "fullName", l.next_action_at AS "nextActionAt" FROM leads l
            WHERE l.tenant_id = $1 AND l.assigned_agent_code = $2 AND l.stage = 'APPOINTMENT'
              AND l.next_action_at >= $3 AND l.next_action_at < $4 AND ${LIVE_LEAD}
            ORDER BY l.next_action_at, l.id`,
    [tenantId, agentCode, start, end],
  );
}

/** TASK-7: appointments of assigned leads in (`from`, `to`]. */
export function appointmentsSoon(
  db: EntityManager,
  tenantId: string,
  from: Date,
  to: Date,
): Promise<{ id: string; agentCode: string; at: Date }[]> {
  return rowsOf<{ id: string; agentCode: string; at: Date }>(
    db,
    `SELECT id, assigned_agent_code AS "agentCode", next_action_at AS at FROM leads
          WHERE tenant_id = $1 AND stage = 'APPOINTMENT' AND assigned_agent_code IS NOT NULL
            AND next_action_at > $2 AND next_action_at <= $3 AND ${LIVE}`,
    [tenantId, from, to],
  );
}

/** LEAD-29: untouched leads assigned in (`from`, `to`], so close to their contact deadline. */
export function leadsNearDeadline(
  db: EntityManager,
  tenantId: string,
  from: Date,
  to: Date,
): Promise<{ id: string; agentCode: string; assignedAt: Date }[]> {
  return rowsOf<{ id: string; agentCode: string; assignedAt: Date }>(
    db,
    `SELECT id, assigned_agent_code AS "agentCode", assigned_at AS "assignedAt" FROM leads
          WHERE tenant_id = $1 AND assigned_agent_code IS NOT NULL
            AND assigned_at > $2 AND assigned_at <= $3
            AND first_contact_at IS NULL AND interest IS NULL AND care_status IS NULL
            AND ${LIVE}`,
    [tenantId, from, to],
  );
}

/** Decided 16/12/2026: names of the leads team notices list, leaving out those deleted. */
export function liveLeadNames(
  db: EntityManager,
  scope: Scope,
  ids: string[],
): Promise<{ id: string; name: string }[]> {
  return rowsOf<{ id: string; name: string }>(
    db,
    `SELECT id, full_name AS name FROM leads
      WHERE tenant_id = $1 AND id = ANY($2::uuid[])
        AND deleted_at IS NULL AND erased_at IS NULL`,
    [scope.tenantId, ids],
  );
}

/**
 * Names and assignees of the leads requests name (AssignmentAppliersService). Decided 16/12/2026:
 * `deleted` marks a lead in the bin, merged or erased, which the page shows without a link.
 */
export function requestLeadNames(
  db: EntityManager,
  scope: Scope,
  ids: string[],
): Promise<
  { id: string; name: string; agentCode: string | null; deleted: boolean }[]
> {
  return rowsOf<{
    id: string;
    name: string;
    agentCode: string | null;
    deleted: boolean;
  }>(
    db,
    `SELECT id, full_name AS name, assigned_agent_code AS "agentCode",
            (deleted_at IS NOT NULL OR erased_at IS NOT NULL) AS deleted
       FROM leads
      WHERE tenant_id = $1 AND id = ANY($2::uuid[])`,
    [scope.tenantId, ids],
  );
}

/** LEAD-32: the assignee of each lead linked to these clients. */
export function linkedLeadAgents(
  db: EntityManager,
  scope: Scope,
  ids: readonly string[],
): Promise<{ client_id: string; assigned_agent_code: string | null }[]> {
  return rowsOf<{
    client_id: string;
    assigned_agent_code: string | null;
  }>(
    db,
    `SELECT client_id, assigned_agent_code FROM leads
        WHERE tenant_id = $1 AND client_id = ANY($2::uuid[]) AND link_status = 'CONFIRMED'`,
    [scope.tenantId, ids],
  );
}
