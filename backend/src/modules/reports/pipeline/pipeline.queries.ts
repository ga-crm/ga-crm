import type { EntityManager } from 'typeorm';
import { rowsOf } from '../../../core/persistence/sql.js';
import { IN_USE, PIPELINE_STAGES } from '../shared/report.constants.js';
import { agentFilter } from '../shared/report-scope.access.js';
import type { ReportScope } from '../shared/report-scope.access.js';

/** R5: the leads still in the pipeline, with the time they entered their stage. */
export function openLeads(
  db: EntityManager,
  scope: ReportScope,
): Promise<
  {
    agentCode: string | null;
    stage: string;
    valueVnd: string | null;
    since: Date;
  }[]
> {
  const params: unknown[] = [scope.tenantId, [...PIPELINE_STAGES]];
  return rowsOf<{
    agentCode: string | null;
    stage: string;
    valueVnd: string | null;
    since: Date;
  }>(
    db,
    `SELECT l.assigned_agent_code AS "agentCode", l.stage, l.value_vnd AS "valueVnd",
            coalesce((SELECT max(h.changed_at) FROM lead_history h
                       WHERE h.tenant_id = l.tenant_id AND h.lead_id = l.id AND h.field = 'stage'),
                     l.created_at) AS since
       FROM leads l
      WHERE l.tenant_id = $1 AND ${IN_USE} AND l.stage = ANY($2::text[])
            ${agentFilter(scope, 'l.assigned_agent_code', params)}`,
    params,
  );
}
