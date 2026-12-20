import type { EntityManager } from 'typeorm';
import { rowsOf } from '../../../core/persistence/sql.js';
import { IN_USE } from '../shared/report.constants.js';
import { agentFilter } from '../shared/report-scope.access.js';
import type { ReportScope } from '../shared/report-scope.access.js';

export interface ConversionRow {
  agent: string | null;
  interest: string | null;
  total: number;
  contacted: number;
  timed: number;
  in24h: number;
  overdue: number;
  /** Decided 20/12/2026 (owner): each level of care on its own, never added together. */
  highPotential: number;
  lowPotential: number;
  won: number;
  dropped: number;
}

/** R1: leads dated in the period, by assignee and interest. */
export function conversionRows(
  db: EntityManager,
  scope: ReportScope,
  from: string,
  to: string,
  overdueBefore: Date,
): Promise<ConversionRow[]> {
  const params: unknown[] = [scope.tenantId, from, to, overdueBefore];
  return rowsOf<ConversionRow>(
    db,
    `SELECT l.assigned_agent_code AS agent, l.interest, count(*)::int AS total,
            count(*) FILTER (WHERE l.first_contact_at IS NOT NULL OR l.interest IS NOT NULL
                                OR l.care_status IS NOT NULL)::int AS contacted,
            count(*) FILTER (WHERE l.first_contact_at IS NOT NULL
                               AND l.assigned_at IS NOT NULL)::int AS timed,
            count(*) FILTER (WHERE l.first_contact_at IS NOT NULL AND l.assigned_at IS NOT NULL
                               AND l.first_contact_at - l.assigned_at <= interval '1 day')::int AS in24h,
            -- LEAD-29 with the GA's own deadline
            count(*) FILTER (WHERE l.assigned_agent_code IS NOT NULL AND l.assigned_at < $4
                               AND l.first_contact_at IS NULL AND l.interest IS NULL
                               AND l.care_status IS NULL)::int AS overdue,
            count(*) FILTER (WHERE l.care_status = 'HIGH_POTENTIAL')::int AS "highPotential",
            count(*) FILTER (WHERE l.care_status = 'LOW_POTENTIAL')::int AS "lowPotential",
            count(*) FILTER (WHERE l.care_status = 'WON')::int AS won,
            count(*) FILTER (WHERE l.care_status = 'DROPPED')::int AS dropped
       FROM leads l
      WHERE l.tenant_id = $1 AND ${IN_USE} AND l.lead_date BETWEEN $2 AND $3
            ${agentFilter(scope, 'l.assigned_agent_code', params)}
      GROUP BY 1, 2`,
    params,
  );
}
