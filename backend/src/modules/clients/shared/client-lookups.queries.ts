import type { EntityManager } from 'typeorm';
import type { Scope } from '../../../common/rbac.js';
import { rowsOf } from '../../../core/persistence/sql.js';

/**
 * Reads of `clients`, `policies` and `applications` that other modules ask for
 * (docs/kien-truc-backend.md, section 6.3): the clients tasks belong to, "Hôm nay"'s care list and
 * the care signals of the morning round (work, through clients.api.ts); the APE a campaign brought
 * (campaigns); the clients requests name (assignments) and the clients someone leaving owns
 * (users), which ClientHooksService registers.
 */

/** CUS-13 */
const ISSUED_APPLICATION = 'Đã phát hành hợp đồng';

/** The clients of a list of tasks: name, and who owns them (NOTE-5). */
export function taskClients(
  db: EntityManager,
  tenantId: string,
  ids: string[],
): Promise<{ id: string; name: string; ownerAgentCodes: string[] }[]> {
  return rowsOf<{
    id: string;
    name: string;
    ownerAgentCodes: string[];
  }>(
    db,
    `SELECT id, name, owner_agent_codes AS "ownerAgentCodes"
             FROM clients WHERE tenant_id = $1 AND id = ANY($2::uuid[])`,
    [tenantId, ids],
  );
}

/** TASK-5: the clients an agent owns, with their birthday. */
export function ownedClients(
  db: EntityManager,
  tenantId: string,
  agentCode: string,
): Promise<{ id: string; name: string; birthDayMonth: string | null }[]> {
  return rowsOf<{
    id: string;
    name: string;
    birthDayMonth: string | null;
  }>(
    db,
    `SELECT id, name, birth_day_month AS "birthDayMonth"
         FROM clients WHERE tenant_id = $1 AND owner_agent_codes @> ARRAY[$2]::text[]`,
    [tenantId, agentCode],
  );
}

/** TASK-5: policies these clients hold with a premium due between two days. */
export function premiumsDue(
  db: EntityManager,
  tenantId: string,
  holderIds: string[],
  from: string,
  to: string,
): Promise<
  {
    policyNo: string;
    holderClientId: string;
    premiumDueDate: string;
    basePremiumVnd: string;
    status: string | null;
  }[]
> {
  return rowsOf<{
    policyNo: string;
    holderClientId: string;
    premiumDueDate: string;
    basePremiumVnd: string;
    status: string | null;
  }>(
    db,
    `SELECT policy_no AS "policyNo", holder_client_id AS "holderClientId",
                  premium_due_date::text AS "premiumDueDate", base_premium_vnd AS "basePremiumVnd", status
             FROM policies
            WHERE tenant_id = $1 AND holder_client_id = ANY($2::uuid[])
              AND premium_due_date BETWEEN $3 AND $4
            ORDER BY premium_due_date, policy_no`,
    [tenantId, holderIds, from, to],
  );
}

/** SIG-2: every policy of the GA with a premium due between two days. */
export function policiesDueBetween(
  db: EntityManager,
  tenantId: string,
  from: string,
  to: string,
): Promise<
  {
    policyNo: string;
    holderClientId: string | null;
    premiumDueDate: string;
    status: string | null;
  }[]
> {
  return rowsOf<{
    policyNo: string;
    holderClientId: string | null;
    premiumDueDate: string;
    status: string | null;
  }>(
    db,
    `SELECT policy_no AS "policyNo", holder_client_id AS "holderClientId",
                premium_due_date::text AS "premiumDueDate", status
           FROM policies
          WHERE tenant_id = $1 AND premium_due_date BETWEEN $2 AND $3`,
    [tenantId, from, to],
  );
}

/** SIG-2: these clients, and those with a birthday on one of `days` (`dd/mm`), with their owners. */
export function signalClients(
  db: EntityManager,
  tenantId: string,
  ids: string[],
  days: string[],
): Promise<
  { id: string; birthDayMonth: string | null; ownerAgentCodes: string[] }[]
> {
  return rowsOf<{
    id: string;
    birthDayMonth: string | null;
    ownerAgentCodes: string[];
  }>(
    db,
    `SELECT id, birth_day_month AS "birthDayMonth",
                owner_agent_codes AS "ownerAgentCodes"
           FROM clients
          WHERE tenant_id = $1
            AND (id = ANY($2::uuid[]) OR birth_day_month = ANY($3::text[]))`,
    [tenantId, ids, days],
  );
}

/** CMP-3: the APE of these applications once issued (CUS-13), as text. */
export async function issuedApe(
  db: EntityManager,
  tenantId: string,
  applicationNos: string[],
): Promise<{ ape: string | null }> {
  const [row] = await rowsOf<{ ape: string | null }>(
    db,
    `SELECT sum(ape_vnd)::text AS ape FROM applications
              WHERE tenant_id = $1 AND application_no = ANY($2)
                AND (status = $3 OR issued_date IS NOT NULL)`,
    [tenantId, applicationNos, ISSUED_APPLICATION],
  );
  return row;
}

/** Names and first owner of the clients requests name (AssignmentAppliersService). */
export function requestClientNames(
  db: EntityManager,
  scope: Scope,
  ids: string[],
): Promise<{ id: string; name: string; agentCode: string | null }[]> {
  return rowsOf<{ id: string; name: string; agentCode: string | null }>(
    db,
    `SELECT id, name, owner_agent_codes[1] AS "agentCode" FROM clients
      WHERE tenant_id = $1 AND id = ANY($2::uuid[])`,
    [scope.tenantId, ids],
  );
}

/** Open question 12e: the clients each of these agent codes owns (UserDepartureService). */
export async function ownedClientCounts(
  db: EntityManager,
  tenantId: string,
  codes: string[],
): Promise<Map<string, number>> {
  const rows = await rowsOf<{ code: string; clients: number }>(
    db,
    `SELECT d.code,
            (SELECT count(*)::int FROM clients c
              WHERE c.tenant_id = $1 AND d.code = ANY(c.owner_agent_codes)) AS clients
       FROM unnest($2::text[]) AS d(code)`,
    [tenantId, codes],
  );
  return new Map(rows.map((row) => [row.code, row.clients]));
}
