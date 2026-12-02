import type { EntityManager } from 'typeorm';
import { rowsOf } from '../../../core/persistence/sql.js';
import { IN_USE, PIPELINE_STAGES } from '../shared/report.constants.js';
import { agentFilter } from '../shared/report-scope.access.js';
import type { ReportScope } from '../shared/report-scope.access.js';

/** RPT-3: the leads of the person's report scope. */
const filter = (scope: ReportScope, params: unknown[]) =>
  agentFilter(scope, 'l.assigned_agent_code', params);

/** The open leads and their value, by pipeline stage, as of now. */
export function stageTotals(
  db: EntityManager,
  scope: ReportScope,
): Promise<{ stage: string; count: number; value: string }[]> {
  const stageParams: unknown[] = [scope.tenantId, [...PIPELINE_STAGES]];
  return rowsOf<{
    stage: string;
    count: number;
    value: string;
  }>(
    db,
    `SELECT l.stage, count(*)::int AS count, coalesce(sum(l.value_vnd), 0)::text AS value
       FROM leads l
      WHERE l.tenant_id = $1 AND ${IN_USE} AND l.stage = ANY($2::text[]) ${filter(scope, stageParams)}
      GROUP BY 1`,
    stageParams,
  );
}

/**
 * RPT-8: leads created, contacted and won per Vietnam day, from `prevFrom` (the start of the period
 * before) to `to`.
 */
export function dayCounts(
  db: EntityManager,
  scope: ReportScope,
  range: { prevFrom: string; to: string; prevStart: Date; end: Date },
): Promise<{ day: string; created: number; contacted: number; won: number }[]> {
  const dayParams: unknown[] = [
    scope.tenantId,
    range.prevFrom,
    range.to,
    range.prevStart,
    range.end,
  ];
  return rowsOf<{
    day: string;
    created: number;
    contacted: number;
    won: number;
  }>(
    db,
    `SELECT day, sum(created)::int AS created, sum(contacted)::int AS contacted, sum(won)::int AS won FROM (
       SELECT l.lead_date::text AS day, 1 AS created, 0 AS contacted,
              CASE WHEN l.care_status = 'WON' THEN 1 ELSE 0 END AS won
         FROM leads l
        WHERE l.tenant_id = $1 AND ${IN_USE} AND l.lead_date BETWEEN $2 AND $3 ${filter(scope, dayParams)}
       UNION ALL
       SELECT ((l.first_contact_at + interval '7 hours')::date)::text, 0, 1, 0
         FROM leads l
        WHERE l.tenant_id = $1 AND ${IN_USE} AND l.first_contact_at >= $4 AND l.first_contact_at < $5
              ${filter(scope, dayParams)}
     ) counted GROUP BY day`,
    dayParams,
  );
}

/**
 * Open leads and pipeline value at the end of each day, worked back from now: every lead
 * creation and stage change in the period moved them by one lead and its value, so undoing
 * the later ones gives an earlier day. Leads in the bin are left out (LEAD-40); a lead's value
 * is its current one, and a FC or a line sees the leads they hold now.
 */
export function stageMoves(
  db: EntityManager,
  scope: ReportScope,
  prevStart: Date,
): Promise<{ day: string; leads: number; value: string }[]> {
  const moveParams: unknown[] = [
    scope.tenantId,
    [...PIPELINE_STAGES],
    prevStart,
  ];
  return rowsOf<{ day: string; leads: number; value: string }>(
    db,
    `WITH scoped AS (
       SELECT l.id, l.stage, l.created_at, coalesce(l.value_vnd, 0) AS value
         FROM leads l
        WHERE l.tenant_id = $1 AND ${IN_USE} ${filter(scope, moveParams)}
     ), moved AS (
       -- A new lead enters the pipeline if its first stage was a pipeline stage
       SELECT s.created_at AS at, s.value,
              CASE WHEN coalesce(first.old_value, s.stage) = ANY($2::text[]) THEN 1 ELSE 0 END AS step
         FROM scoped s
         LEFT JOIN LATERAL (
           SELECT h.old_value FROM lead_history h
            WHERE h.tenant_id = $1 AND h.lead_id = s.id AND h.field = 'stage'
            ORDER BY h.changed_at LIMIT 1
         ) first ON true
        WHERE s.created_at >= $3
       UNION ALL
       SELECT h.changed_at, s.value,
              (CASE WHEN h.new_value = ANY($2::text[]) THEN 1 ELSE 0 END)
            - (CASE WHEN h.old_value = ANY($2::text[]) THEN 1 ELSE 0 END)
         FROM lead_history h JOIN scoped s ON s.id = h.lead_id
        WHERE h.tenant_id = $1 AND h.field = 'stage' AND h.changed_at >= $3
     )
     SELECT ((at + interval '7 hours')::date)::text AS day, sum(step)::int AS leads,
            sum(step * value)::text AS value
       FROM moved WHERE step <> 0 GROUP BY 1`,
    moveParams,
  );
}

/** Leads dated in the period, and those won, by source. */
export function sourceCounts(
  db: EntityManager,
  scope: ReportScope,
  from: string,
  to: string,
): Promise<{ code: string | null; count: number; won: number }[]> {
  const sourceParams: unknown[] = [scope.tenantId, from, to];
  return rowsOf<{
    code: string | null;
    count: number;
    won: number;
  }>(
    db,
    `SELECT l.source AS code, count(*)::int AS count,
            count(*) FILTER (WHERE l.care_status = 'WON')::int AS won
       FROM leads l
      WHERE l.tenant_id = $1 AND ${IN_USE} AND l.lead_date BETWEEN $2 AND $3 ${filter(scope, sourceParams)}
      GROUP BY 1`,
    sourceParams,
  );
}

/** Per assignee: open leads now, and leads first contacted in the period. */
export function agentLoads(
  db: EntityManager,
  scope: ReportScope,
  start: Date,
  end: Date,
): Promise<
  {
    agentCode: string | null;
    name: string | null;
    open: number;
    contacted: number;
  }[]
> {
  const agentParams: unknown[] = [
    scope.tenantId,
    [...PIPELINE_STAGES],
    start,
    end,
  ];
  return rowsOf<{
    agentCode: string | null;
    name: string | null;
    open: number;
    contacted: number;
  }>(
    db,
    `SELECT l.assigned_agent_code AS "agentCode", a.name,
            count(*) FILTER (WHERE l.stage = ANY($2::text[]))::int AS open,
            count(*) FILTER (WHERE l.first_contact_at >= $3 AND l.first_contact_at < $4)::int AS contacted
       FROM leads l
       LEFT JOIN agents a ON a.tenant_id = l.tenant_id AND a.agent_code = l.assigned_agent_code
      WHERE l.tenant_id = $1 AND ${IN_USE} ${filter(scope, agentParams)}
      GROUP BY 1, 2`,
    agentParams,
  );
}
