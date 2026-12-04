import type { EntityManager } from 'typeorm';
import { and, positional, sql } from '../../../core/persistence/fragment.js';
import type { Sql } from '../../../core/persistence/fragment.js';
import { rowsOf } from '../../../core/persistence/sql.js';
import { agentFilter } from '../shared/report-scope.access.js';
import type { ReportScope } from '../shared/report-scope.access.js';

/**
 * R7: the owners of the GA's clients in the report, all of them or those a list signal picks
 * (SIG-1, the client list's own clause).
 */
export function clientOwners(
  db: EntityManager,
  scope: ReportScope,
  signal?: Sql,
): Promise<{ ownerAgentCodes: string[] }[]> {
  const owners = scope.all
    ? null
    : sql`c.owner_agent_codes && ${scope.codes}::text[]`;
  const mine = sql`c.tenant_id = ${scope.tenantId}`;
  const [where, params] = positional(and(mine, owners, signal));
  return rowsOf<{ ownerAgentCodes: string[] }>(
    db,
    `SELECT c.owner_agent_codes AS "ownerAgentCodes" FROM clients c WHERE ${where}`,
    params,
  );
}

/** R7: contacts and notes on clients in the period. */
export function clientWork(
  db: EntityManager,
  scope: ReportScope,
  start: Date,
  end: Date,
): Promise<{ agentCode: string; clientId: string; type: string }[]> {
  const params: unknown[] = [scope.tenantId, start, end];
  return rowsOf<{
    agentCode: string;
    clientId: string;
    type: string;
  }>(
    db,
    `SELECT agent_code AS "agentCode", client_id AS "clientId", type FROM interactions
      WHERE tenant_id = $1 AND client_id IS NOT NULL AND agent_code IS NOT NULL
        AND occurred_at >= $2 AND occurred_at < $3
        ${agentFilter(scope, 'agent_code', params)}`,
    params,
  );
}
