import type { EntityManager } from 'typeorm';
import { rowsOf } from '../../../core/persistence/sql.js';

/**
 * The agents "Hôm nay" lists, through the published columns of `agents`
 * (docs/kien-truc-backend.md, section 6.3). Their last Success upload comes from the imports module
 * through ImportFilesService of clients.api.ts.
 */

/** Section 16.2: each working agent, by name. */
export function workingAgents(
  db: EntityManager,
  tenantId: string,
): Promise<{ agentCode: string; name: string }[]> {
  return rowsOf<{ agentCode: string; name: string }>(
    db,
    `SELECT a.agent_code AS "agentCode", a.name
         FROM agents a
        WHERE a.tenant_id = $1 AND a.end_date IS NULL
        ORDER BY a.name, a.agent_code`,
    [tenantId],
  );
}
