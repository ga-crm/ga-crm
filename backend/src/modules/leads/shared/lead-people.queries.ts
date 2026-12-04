import type { EntityManager } from 'typeorm';
import type { Scope } from '../../../common/rbac.js';
import { rowsOf } from '../../../core/persistence/sql.js';
import { CLOSED_CARE, departedCodesSql } from '../../access/access.api.js';
import { STOPPED_AGENT_STATUS } from '../../agents/agents.api.js';

/**
 * The work people who have left still hold. Agents and accounts are read through their published
 * columns (docs/kien-truc-backend.md, section 6.3); the clients they own are counted by the
 * clients module (UserDepartureService of users.api.ts).
 */

/**
 * Open question 12e: everyone who has left with work in their name, with their open leads
 * (LEAD-23). The clients they own are counted apart (DepartedLeadsService).
 */
export function departedWork(
  db: EntityManager,
  scope: Scope,
): Promise<
  {
    agent_code: string;
    name: string | null;
    status: string;
    leads: number;
  }[]
> {
  return rowsOf<{
    agent_code: string;
    name: string | null;
    status: string;
    leads: number;
  }>(
    db,
    `WITH departed AS ${departedCodesSql('$1', '$2')}
         SELECT d.agent_code,
                coalesce(
                  (SELECT g.name FROM agents g WHERE g.tenant_id = $1 AND g.agent_code = d.agent_code),
                  (SELECT u.name FROM users u WHERE u.tenant_id = $1 AND u.agent_code = d.agent_code
                    ORDER BY u.archived_at DESC NULLS FIRST LIMIT 1)) AS name,
                CASE WHEN EXISTS (SELECT 1 FROM users u WHERE u.tenant_id = $1 AND u.agent_code = d.agent_code
                                    AND u.status = 'ARCHIVED') THEN 'ARCHIVED'
                     WHEN EXISTS (SELECT 1 FROM users u WHERE u.tenant_id = $1 AND u.agent_code = d.agent_code
                                    AND u.status = 'DISABLED') THEN 'DISABLED'
                     ELSE 'STOPPED' END AS status,
                (SELECT count(*)::int FROM leads l
                  WHERE l.tenant_id = $1 AND l.assigned_agent_code = d.agent_code
                    AND l.deleted_at IS NULL AND l.erased_at IS NULL
                    AND (l.care_status IS NULL OR l.care_status NOT IN ${CLOSED_CARE})) AS leads
           FROM departed d`,
    [scope.tenantId, STOPPED_AGENT_STATUS],
  );
}

/**
 * Open question 12e: the open leads (LEAD-23) assigned to each of these codes, for the users module
 * when someone leaves (UserDepartureService).
 */
export async function openLeadsByCode(
  db: EntityManager,
  tenantId: string,
  codes: string[],
): Promise<Map<string, number>> {
  const rows = await rowsOf<{ code: string; leads: number }>(
    db,
    `SELECT d.code,
            (SELECT count(*)::int FROM leads l
                WHERE l.tenant_id = $1 AND l.assigned_agent_code = d.code AND l.deleted_at IS NULL
                  AND l.erased_at IS NULL AND (l.care_status IS NULL OR l.care_status NOT IN ${CLOSED_CARE})) AS leads
       FROM unnest($2::text[]) AS d(code)`,
    [tenantId, codes],
  );
  return new Map(rows.map((row) => [row.code, row.leads]));
}
