import type { EntityManager } from 'typeorm';
import type { Scope } from '../../../common/rbac.js';
import { rowsOf } from '../../../core/persistence/sql.js';
import type {
  AssignmentKind,
  AssignmentStatus,
  RequestRow,
} from './assignment-requests.types.js';

const COLUMNS = `id, kind, record_ids AS "recordIds", to_agent_code AS "toAgentCode",
  requested_by AS "requestedBy", created_at AS "createdAt", status,
  decided_by AS "decidedBy", decided_at AS "decidedAt", note, reason`;

export async function insertRequest(
  db: EntityManager,
  scope: Scope,
  request: {
    kind: AssignmentKind;
    recordIds: readonly string[];
    agentCode: string | null;
    requestedBy: string;
    reason: string | null;
  },
): Promise<string> {
  const [row] = await rowsOf<{ id: string }>(
    db,
    `INSERT INTO assignment_requests (tenant_id, kind, record_ids, to_agent_code, requested_by, reason)
     VALUES ($1, $2, $3::uuid[], $4, $5, $6) RETURNING id`,
    [
      scope.tenantId,
      request.kind,
      [...request.recordIds],
      request.agentCode,
      request.requestedBy,
      request.reason,
    ],
  );
  return row.id;
}

/**
 * The newest 200 requests of the GA. `requester` keeps those one user sent, and with `orSupport`
 * also every request for a supporter.
 */
export function requestRows(
  db: EntityManager,
  scope: Scope,
  filter: {
    requester?: string;
    orSupport?: boolean;
    status?: AssignmentStatus;
  },
): Promise<RequestRow[]> {
  const params: unknown[] = [scope.tenantId];
  const where = ['tenant_id = $1'];
  if (filter.requester)
    where.push(
      filter.orSupport
        ? `(requested_by = $${params.push(filter.requester)} OR kind = 'SUPPORT')`
        : `requested_by = $${params.push(filter.requester)}`,
    );
  if (filter.status) where.push(`status = $${params.push(filter.status)}`);
  return rowsOf<RequestRow>(
    db,
    `SELECT ${COLUMNS} FROM assignment_requests WHERE ${where.join(' AND ')}
      ORDER BY created_at DESC, id DESC LIMIT 200`,
    params,
  );
}

/** Locks one request of the GA, if there is one. */
export async function lockRequest(
  db: EntityManager,
  scope: Scope,
  id: string,
): Promise<RequestRow | undefined> {
  const [row] = await rowsOf<RequestRow>(
    db,
    `SELECT ${COLUMNS} FROM assignment_requests
      WHERE tenant_id = $1 AND id = $2 FOR UPDATE`,
    [scope.tenantId, id],
  );
  return row;
}

export async function decideRequest(
  db: EntityManager,
  scope: Scope,
  id: string,
  decision: {
    status: AssignmentStatus;
    decidedBy: string;
    note: string | null;
  },
): Promise<void> {
  await db.query(
    `UPDATE assignment_requests
        SET status = $3, decided_by = $4, decided_at = now(), note = $5
      WHERE tenant_id = $1 AND id = $2`,
    [scope.tenantId, id, decision.status, decision.decidedBy, decision.note],
  );
}

/** Decided 29/11/2026: a supporter added answers the lead's requests for one (leads asks). */
export function approveSupportRequests(
  db: EntityManager,
  scope: Scope,
  leadId: string,
  decidedBy: string,
): Promise<{ id: string; requestedBy: string }[]> {
  return rowsOf<{ id: string; requestedBy: string }>(
    db,
    `UPDATE assignment_requests
            SET status = 'APPROVED', decided_by = $3, decided_at = now()
          WHERE tenant_id = $1 AND kind = 'SUPPORT' AND status = 'PENDING' AND record_ids[1] = $2::uuid
          RETURNING id, requested_by AS "requestedBy"`,
    [scope.tenantId, leadId, decidedBy],
  );
}

/** The request for a supporter on this lead that still waits, if any. */
export function waitingSupportRequest(
  db: EntityManager,
  scope: Scope,
  leadId: string,
): Promise<{ id: string; requestedBy: string }[]> {
  return rowsOf<{ id: string; requestedBy: string }>(
    db,
    `SELECT id, requested_by AS "requestedBy" FROM assignment_requests
        WHERE tenant_id = $1 AND kind = 'SUPPORT' AND status = 'PENDING' AND record_ids[1] = $2::uuid
        ORDER BY created_at LIMIT 1`,
    [scope.tenantId, leadId],
  );
}

/** The supporter's request to leave this lead that still waits, if any. */
export function waitingLeaveRequest(
  db: EntityManager,
  scope: Scope,
  userId: string,
  leadId: string,
): Promise<{ id: string }[]> {
  return rowsOf<{ id: string }>(
    db,
    `SELECT id FROM assignment_requests
        WHERE tenant_id = $1 AND kind = 'LEAVE_SUPPORT' AND status = 'PENDING'
          AND requested_by = $2 AND record_ids[1] = $3::uuid
        LIMIT 1`,
    [scope.tenantId, userId, leadId],
  );
}

/** Decided 09/12/2026: the pending requests to give records to this agent. */
export async function pendingToAgent(
  db: EntityManager,
  tenantId: string,
  code: string,
): Promise<number> {
  const [row] = await rowsOf<{ count: number }>(
    db,
    `SELECT count(*)::int AS count FROM assignment_requests
      WHERE tenant_id = $1 AND to_agent_code = $2 AND status = 'PENDING'`,
    [tenantId, code],
  );
  return row?.count ?? 0;
}

/** Decided 09/12/2026: cancels them when the agent is removed from the tree. */
export async function cancelPendingToAgent(
  db: EntityManager,
  tenantId: string,
  code: string,
  by: string,
  at: Date,
): Promise<number> {
  const cancelled = await rowsOf<{ id: string }>(
    db,
    `UPDATE assignment_requests SET status = 'CANCELLED', decided_by = $3, decided_at = $4
      WHERE tenant_id = $1 AND to_agent_code = $2 AND status = 'PENDING' RETURNING id`,
    [tenantId, code, by, at],
  );
  return cancelled.length;
}

/** Decided 13/12/2026: a pending request to an account whose code changed goes to the new code. */
export async function retargetPendingToAgent(
  db: EntityManager,
  tenantId: string,
  from: string,
  to: string,
): Promise<number> {
  const moved = await rowsOf<{ id: string }>(
    db,
    `UPDATE assignment_requests SET to_agent_code = $3
      WHERE tenant_id = $1 AND to_agent_code = $2 AND status = 'PENDING' RETURNING id`,
    [tenantId, from, to],
  );
  return moved.length;
}

/**
 * Decided 16/12/2026 (owner): a lead deleted, erased or merged into another can no longer be given
 * to anyone, so the pending requests that name it let it go. A request about other leads too keeps
 * asking for those; a request left with none is cancelled, by whoever removed the lead. Requests
 * about clients name client ids and are left alone.
 */
export async function dropRemovedLeads(
  db: EntityManager,
  tenantId: string,
  leadIds: readonly string[],
  by: string,
  at: Date,
): Promise<{ dropped: number; cancelled: number }> {
  if (leadIds.length === 0) return { dropped: 0, cancelled: 0 };
  const rows = await rowsOf<{ status: AssignmentStatus }>(
    db,
    `WITH hit AS (
       SELECT id, array(SELECT r FROM unnest(record_ids) r WHERE r <> ALL ($2::uuid[])) AS rest
         FROM assignment_requests
        WHERE tenant_id = $1 AND status = 'PENDING' AND kind <> 'CLIENT' AND record_ids && $2::uuid[]
        FOR UPDATE
     )
     UPDATE assignment_requests AS a SET
       record_ids = CASE WHEN cardinality(hit.rest) = 0 THEN a.record_ids ELSE hit.rest END,
       status     = CASE WHEN cardinality(hit.rest) = 0 THEN 'CANCELLED' ELSE a.status END,
       decided_by = CASE WHEN cardinality(hit.rest) = 0 THEN $3::uuid ELSE a.decided_by END,
       decided_at = CASE WHEN cardinality(hit.rest) = 0 THEN $4::timestamptz ELSE a.decided_at END
      FROM hit
     WHERE a.tenant_id = $1 AND a.id = hit.id
     RETURNING a.status`,
    [tenantId, [...leadIds], by, at],
  );
  const cancelled = rows.filter((row) => row.status === 'CANCELLED').length;
  return { dropped: rows.length - cancelled, cancelled };
}
