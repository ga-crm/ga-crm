import type { EntityManager } from 'typeorm';
import { rowsOf } from '../../../core/persistence/sql.js';
import { IN_USE } from '../shared/report.constants.js';
import { agentFilter } from '../shared/report-scope.access.js';
import type { ReportScope } from '../shared/report-scope.access.js';
import type { FunnelGroup } from './funnel.constants.js';
import type { FunnelGroupRow } from './funnel.rules.js';

/** CUS-13 */
const ISSUED_APPLICATION = 'Đã phát hành hợp đồng';

/** R3: the lead column each funnel groups by. */
const FUNNEL_COLUMN: Record<FunnelGroup, string> = {
  source: 'l.source',
  campaign: 'l.campaign_id',
  phoneSource: 'l.phone_source',
};

/** R3: leads dated in the period, down the funnel, by source, campaign or phone source. */
export function funnelGroups(
  db: EntityManager,
  scope: ReportScope,
  groupBy: FunnelGroup,
  from: string,
  to: string,
  opportunity: string[],
): Promise<FunnelGroupRow[]> {
  const params: unknown[] = [scope.tenantId, from, to, opportunity];
  return rowsOf<FunnelGroupRow>(
    db,
    `SELECT ${FUNNEL_COLUMN[groupBy]}::text AS key, count(*)::int AS leads,
            count(*) FILTER (WHERE l.first_contact_at IS NOT NULL OR l.interest IS NOT NULL
                                OR l.care_status IS NOT NULL)::int AS contacted,
            count(*) FILTER (WHERE l.interest = ANY($4::text[]))::int AS opportunity,
            count(*) FILTER (WHERE l.care_status = 'WON')::int AS won,
            count(*) FILTER (WHERE l.link_status = 'CONFIRMED')::int AS linked,
            count(*) FILTER (WHERE l.stage = 'ISSUED')::int AS issued,
            coalesce(array_agg(l.application_no)
                       FILTER (WHERE l.link_status = 'CONFIRMED' AND l.application_no IS NOT NULL),
                     '{}') AS "applicationNos"
       FROM leads l
      WHERE l.tenant_id = $1 AND ${IN_USE} AND l.lead_date BETWEEN $2 AND $3
            ${agentFilter(scope, 'l.assigned_agent_code', params)}
      GROUP BY 1`,
    params,
  );
}

/** R3: APE issued from the applications of linked leads (as CMP-3). */
export function issuedApplications(
  db: EntityManager,
  tenantId: string,
  applicationNos: string[],
): Promise<{ applicationNo: string; apeVnd: string | null }[]> {
  return rowsOf<{ applicationNo: string; apeVnd: string | null }>(
    db,
    `SELECT application_no AS "applicationNo", ape_vnd AS "apeVnd" FROM applications
      WHERE tenant_id = $1 AND application_no = ANY($2::text[])
        AND (status = $3 OR issued_date IS NOT NULL)`,
    [tenantId, applicationNos, ISSUED_APPLICATION],
  );
}

/** R3: the name and budget of the campaigns of the rows. */
export function campaignsWithIds(
  db: EntityManager,
  tenantId: string,
  ids: string[],
): Promise<{ id: string; name: string; budgetVnd: string | null }[]> {
  return rowsOf<{ id: string; name: string; budgetVnd: string | null }>(
    db,
    `SELECT id, name, budget_vnd AS "budgetVnd" FROM campaigns
      WHERE tenant_id = $1 AND id = ANY($2::uuid[])`,
    [tenantId, ids],
  );
}
