import type { EntityManager } from 'typeorm';
import { rowsOf } from '../../../core/persistence/sql.js';
import { agentFilter } from './report-scope.access.js';
import type { ReportScope } from './report-scope.access.js';
import type { TreeAgent } from './report-tree.rules.js';

/** The agents of the report, for the tree. */
export function treeAgents(
  db: EntityManager,
  scope: ReportScope,
): Promise<TreeAgent[]> {
  const params: unknown[] = [scope.tenantId];
  return rowsOf<TreeAgent>(
    db,
    `SELECT agent_code AS "agentCode", name, rank, manager_code AS "managerCode"
       FROM agents WHERE tenant_id = $1 ${agentFilter(scope, 'agent_code', params)}`,
    params,
  );
}
