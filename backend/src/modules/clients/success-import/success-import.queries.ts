import type { EntityManager } from 'typeorm';
import type { Scope } from '../../../common/rbac.js';
import { rowsOf } from '../../../core/persistence/sql.js';
import { insertRows, updateRows } from '../../../core/persistence/upsert.js';
import { Application, Client, Policy } from '../shared/client.entities.js';
import type { LinkSource } from '../shared/client.constants.js';

type Row = Record<string, unknown>;

/** The clients with these Success codes (`clients.success_code`). */
export function clientIdsOfCodes(
  db: EntityManager,
  scope: Scope,
  codes: readonly string[],
): Promise<{ id: string; success_code: string }[]> {
  return rowsOf<{ id: string; success_code: string }>(
    db,
    `SELECT id, success_code FROM clients WHERE tenant_id = $1 AND success_code = ANY($2::text[])`,
    [scope.tenantId, codes],
  );
}

/** MAN-8: a client added by hand takes the code the file gives them on their policy. */
export async function adoptCode(
  db: EntityManager,
  tenantId: string,
  clientId: string,
  clientCode: string,
): Promise<void> {
  await db.query(
    `UPDATE clients SET success_code = $3 WHERE tenant_id = $1 AND id = $2 AND success_code IS NULL`,
    [tenantId, clientId, clientCode],
  );
}

/** New clients; a code already stored is left as it is. */
export function insertClients(
  db: EntityManager,
  rows: readonly Row[],
): Promise<void> {
  return insertRows(db, Client, rows, { ignoreExisting: true });
}

/** Stored clients, by their Success code. */
export function updateClients(
  db: EntityManager,
  tenantId: string,
  rows: readonly Row[],
): Promise<void> {
  return updateRows(db, Client, tenantId, 'successCode', rows);
}

/** CUS-4: the link a client sheet gives its uploader, added once. */
export async function addSheetLink(
  db: EntityManager,
  tenantId: string,
  clientCode: string,
  link: { agentCode: string; source: LinkSource },
  now: Date,
): Promise<void> {
  await db.query(
    `UPDATE clients SET agent_links = agent_links || jsonb_build_array(
            jsonb_build_object('agentCode', $3::text, 'source', $4::text, 'createdAt', $5::timestamptz))
          WHERE tenant_id = $1 AND success_code = $2
            AND NOT agent_links @> jsonb_build_array(jsonb_build_object('agentCode', $3::text, 'source', $4::text))`,
    [tenantId, clientCode, link.agentCode, link.source, now],
  );
}

export function insertPolicies(
  db: EntityManager,
  rows: readonly Row[],
): Promise<void> {
  return insertRows(db, Policy, rows);
}

/** Stored policies, by their number. */
export function updatePolicies(
  db: EntityManager,
  tenantId: string,
  rows: readonly Row[],
): Promise<void> {
  return updateRows(db, Policy, tenantId, 'policyNo', rows);
}

export function insertApplications(
  db: EntityManager,
  rows: readonly Row[],
): Promise<void> {
  return insertRows(db, Application, rows);
}

/** Stored applications, by their number. */
export function updateApplications(
  db: EntityManager,
  tenantId: string,
  rows: readonly Row[],
): Promise<void> {
  return updateRows(db, Application, tenantId, 'applicationNo', rows);
}
