import type { EntityManager } from 'typeorm';
import { rowsOf } from '../../../core/persistence/sql.js';
import { IN_USE } from '../shared/report.constants.js';
import { agentFilter } from '../shared/report-scope.access.js';
import type { ReportScope } from '../shared/report-scope.access.js';
import type { CrmDetail, SuccessDetail } from './activities.types.js';

/** R2: a contact's person is known by the phone of the lead or the client. */
export function crmContacts(
  db: EntityManager,
  scope: ReportScope,
  start: Date,
  end: Date,
): Promise<
  { agentCode: string; type: string; occurredAt: Date; phone: string | null }[]
> {
  const crmParams: unknown[] = [scope.tenantId, start, end];
  return rowsOf<{
    agentCode: string;
    type: string;
    occurredAt: Date;
    phone: string | null;
  }>(
    db,
    `SELECT i.agent_code AS "agentCode", i.type, i.occurred_at AS "occurredAt",
            CASE WHEN i.lead_id IS NOT NULL THEN l.phone ELSE c.phone END AS phone
       FROM interactions i
       LEFT JOIN leads l ON l.tenant_id = i.tenant_id AND l.id = i.lead_id AND ${IN_USE}
       LEFT JOIN clients c ON c.tenant_id = i.tenant_id AND c.id = i.client_id
      WHERE i.tenant_id = $1 AND i.type IN ('CALL', 'ZALO', 'MEETING', 'SEMINAR')
        AND i.occurred_at >= $2 AND i.occurred_at < $3 AND i.agent_code IS NOT NULL
        ${agentFilter(scope, 'i.agent_code', crmParams)}`,
    crmParams,
  );
}

/** R2: the 07_Activities rows of the period. */
export function successActivities(
  db: EntityManager,
  scope: ReportScope,
  from: string,
  to: string,
): Promise<
  {
    agentCode: string;
    activityType: string;
    callType: string | null;
    activityDate: string;
    status: string;
    phoneKey: string | null;
  }[]
> {
  const successParams: unknown[] = [scope.tenantId, from, to];
  return rowsOf<{
    agentCode: string;
    activityType: string;
    callType: string | null;
    activityDate: string;
    status: string;
    phoneKey: string | null;
  }>(
    db,
    `SELECT agent_code AS "agentCode", activity_type AS "activityType", call_type AS "callType",
            activity_date::text AS "activityDate", status, phone_key AS "phoneKey"
       FROM success_activities
      WHERE tenant_id = $1 AND activity_date BETWEEN $2 AND $3
        ${agentFilter(scope, 'agent_code', successParams)}`,
    successParams,
  );
}

/** R2: leads won in the period, by their current assignee. */
export function wonLeads(
  db: EntityManager,
  scope: ReportScope,
  start: Date,
  end: Date,
): Promise<{ agentCode: string }[]> {
  const wonParams: unknown[] = [scope.tenantId, start, end];
  return rowsOf<{ agentCode: string }>(
    db,
    `SELECT l.assigned_agent_code AS "agentCode" FROM leads l
      WHERE l.tenant_id = $1 AND ${IN_USE} AND l.care_status = 'WON'
        AND l.assigned_agent_code IS NOT NULL
        ${agentFilter(scope, 'l.assigned_agent_code', wonParams)}
        AND EXISTS (SELECT 1 FROM lead_history h
                     WHERE h.tenant_id = l.tenant_id AND h.lead_id = l.id
                       AND h.field = 'careStatus' AND h.new_value = 'WON'
                       AND h.changed_at >= $2 AND h.changed_at < $3)`,
    wonParams,
  );
}

/** Decided 26/11/2026: how far the Success data goes, so a low number is not read as idle. */
export async function successAsOf(
  db: EntityManager,
  tenantId: string,
): Promise<
  { lastActivityDate: string | null; lastImportedAt: Date | null } | undefined
> {
  const [asOf] = await rowsOf<{
    lastActivityDate: string | null;
    lastImportedAt: Date | null;
  }>(
    db,
    `SELECT max(activity_date)::text AS "lastActivityDate", max(last_seen_at) AS "lastImportedAt"
       FROM success_activities WHERE tenant_id = $1`,
    [tenantId],
  );
  return asOf;
}

/** Decided 26/11/2026: the CRM contacts behind a number of R2, oldest first. */
export function crmDetails(
  db: EntityManager,
  scope: ReportScope,
  start: Date,
  end: Date,
  agents: string[],
): Promise<CrmDetail[]> {
  const crmParams: unknown[] = [scope.tenantId, start, end, agents];
  return rowsOf<CrmDetail>(
    db,
    `SELECT i.id, i.agent_code AS "agentCode", i.type, i.occurred_at AS "occurredAt",
            CASE WHEN i.lead_id IS NOT NULL THEN l.phone ELSE c.phone END AS phone,
            left(i.note, 300) AS note, l.id AS "leadId", l.full_name AS "leadName",
            c.id AS "clientId", c.name AS "clientName"
       FROM interactions i
       LEFT JOIN leads l ON l.tenant_id = i.tenant_id AND l.id = i.lead_id AND ${IN_USE}
       LEFT JOIN clients c ON c.tenant_id = i.tenant_id AND c.id = i.client_id
      WHERE i.tenant_id = $1 AND i.type IN ('CALL', 'ZALO', 'MEETING', 'SEMINAR')
        AND i.occurred_at >= $2 AND i.occurred_at < $3 AND i.agent_code = ANY($4::text[])
        ${agentFilter(scope, 'i.agent_code', crmParams)}
      ORDER BY i.occurred_at, i.id`,
    crmParams,
  );
}

/** Decided 26/11/2026: the 07_Activities rows behind a number of R2, oldest first. */
export function successDetails(
  db: EntityManager,
  scope: ReportScope,
  from: string,
  to: string,
  agents: string[],
): Promise<SuccessDetail[]> {
  const successParams: unknown[] = [scope.tenantId, from, to, agents];
  return rowsOf<SuccessDetail>(
    db,
    `SELECT activity_id AS "activityId", agent_code AS "agentCode", activity_type AS "activityType",
            call_type AS "callType", activity_date::text AS "activityDate", started_at AS "startedAt",
            status, phone_key AS "phoneKey", sub_activity_title AS title,
            left(content_note, 300) AS note, location_name AS location, customer_name AS "customerName"
       FROM success_activities
      WHERE tenant_id = $1 AND activity_date BETWEEN $2 AND $3 AND agent_code = ANY($4::text[])
        ${agentFilter(scope, 'agent_code', successParams)}
      ORDER BY started_at, activity_id`,
    successParams,
  );
}
