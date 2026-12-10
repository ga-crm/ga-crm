import type { EntityManager } from 'typeorm';
import { rowsOf } from '../../../core/persistence/sql.js';
import { unlinkLeadsFrom } from '../../leads/leads.api.js';

/**
 * Decided 11/12/2026 (owner): what one written client file created, so the GA director or Admin can
 * delete it and the uploader sends the file again. A client or policy the file created carries
 * `origin = 'IMPORT'` and the commit's time (`imports.committed_at`), shared by every batch.
 * With `ids`, only those clients: part of a file, or one client deleted from its page; then a
 * policy goes only with a client it names as holder or main insured.
 */
export async function importedRecords(
  db: EntityManager,
  tenantId: string,
  which: { at?: Date | null; ids?: readonly string[] },
): Promise<{ clientIds: string[]; policyIds: string[] }> {
  const at = which.at ?? null;
  const clients = await rowsOf<{ id: string }>(
    db,
    `SELECT id FROM clients
      WHERE tenant_id = $1
        AND ($2::timestamptz IS NULL OR (origin = 'IMPORT' AND created_at = $2))
        AND ($3::uuid[] IS NULL OR id = ANY($3::uuid[]))`,
    [tenantId, at, which.ids ?? null],
  );
  const clientIds = clients.map((row) => row.id);
  // A policy of a client deleted goes with it, whoever created the policy
  const policies = await rowsOf<{ id: string }>(
    db,
    `SELECT id FROM policies
      WHERE tenant_id = $1
        AND ((NOT $4 AND origin = 'IMPORT' AND created_at = $2)
          OR holder_client_id = ANY($3::uuid[]) OR insured_client_id = ANY($3::uuid[]))`,
    [tenantId, at ?? new Date(0), clientIds, !!which.ids || !at],
  );
  return { clientIds, policyIds: policies.map((row) => row.id) };
}

export interface ImportedClientRow {
  id: string;
  name: string;
  success_code: string | null;
  policies: number;
  applications: number;
  notes: number;
}

const HANGING = `
  (SELECT count(*) FROM policies p WHERE p.tenant_id = c.tenant_id
     AND (p.holder_client_id = c.id OR p.insured_client_id = c.id))::int AS policies,
  (SELECT count(*) FROM applications a WHERE a.tenant_id = c.tenant_id AND a.client_id = c.id)::int AS applications,
  (SELECT count(*) FROM interactions i WHERE i.tenant_id = c.tenant_id AND i.client_id = c.id
     AND i.lead_id IS NULL)::int AS notes`;

/**
 * Decided 11/12/2026 (owner): what deleting clients takes away, shown before anyone deletes them:
 * the clients a written file created (or the ones named), what hangs on each, the totals, and
 * every client's id so the caller counts their tasks and linked leads (other modules' tables).
 */
export async function clientsToDelete(
  db: EntityManager,
  tenantId: string,
  which: { at?: Date | null; ids?: readonly string[] },
  page: { page: number; pageSize: number },
): Promise<{
  items: ImportedClientRow[];
  ids: string[];
  total: number;
  policies: number;
  applications: number;
  notes: number;
}> {
  const where = `c.tenant_id = $1
    AND ($2::timestamptz IS NULL OR (c.origin = 'IMPORT' AND c.created_at = $2))
    AND ($3::uuid[] IS NULL OR c.id = ANY($3::uuid[]))`;
  const params = [tenantId, which.at ?? null, which.ids ?? null];
  const [totals] = await rowsOf<{
    total: number;
    policies: number;
    applications: number;
    notes: number;
    ids: string[] | null;
  }>(
    db,
    `SELECT count(*)::int AS total, coalesce(sum(policies), 0)::int AS policies,
            coalesce(sum(applications), 0)::int AS applications,
            coalesce(sum(notes), 0)::int AS notes, array_agg(id::text) AS ids
       FROM (SELECT c.id, ${HANGING} FROM clients c WHERE ${where}) counted`,
    params,
  );
  const items = await rowsOf<ImportedClientRow>(
    db,
    `SELECT c.id, c.name, c.success_code, ${HANGING} FROM clients c WHERE ${where}
      ORDER BY c.name, c.id LIMIT $4 OFFSET $5`,
    [...params, page.pageSize, (page.page - 1) * page.pageSize],
  );
  return { items, ...totals, ids: totals.ids ?? [] };
}

/**
 * Deletes those policies and clients for good, with what only they hold: their applications,
 * family links, care records and referrals (cascade), and a client's own notes, comments and tasks.
 * A lead linked to a deleted client keeps its own data and is unlinked. Returns the clients other
 * policies still name, whose agent links must be worked out again.
 */
export async function deleteImportedRecords(
  db: EntityManager,
  tenantId: string,
  { clientIds, policyIds }: { clientIds: string[]; policyIds: string[] },
  releaseTasks: (
    db: EntityManager,
    tenantId: string,
    clientIds: readonly string[],
  ) => Promise<void>,
): Promise<{ applications: number; touched: string[] }> {
  const run = (sql: string, params: unknown[]) =>
    rowsOf<{ id: string }>(db, sql, [tenantId, ...params]);
  const touched = await rowsOf<{ id: string }>(
    db,
    `SELECT DISTINCT unnest(client_ids)::text AS id FROM policies
      WHERE tenant_id = $1 AND id = ANY($2::uuid[])`,
    [tenantId, policyIds],
  );
  await run(
    `DELETE FROM policies WHERE tenant_id = $1 AND id = ANY($2::uuid[])`,
    [policyIds],
  );
  // Other policies stop naming the deleted clients (beneficiaries, extra insured people)
  await run(
    `UPDATE policies SET clients = (
        SELECT coalesce(jsonb_agg(item), '[]'::jsonb) FROM jsonb_array_elements(clients) item
         WHERE NOT (item->>'clientId' = ANY($2::text[])))
      WHERE tenant_id = $1 AND client_ids && $2::uuid[]`,
    [clientIds],
  );
  const applications = await run(
    `DELETE FROM applications WHERE tenant_id = $1 AND client_id = ANY($2::uuid[]) RETURNING id`,
    [clientIds],
  );
  await run(
    `DELETE FROM family_links
      WHERE tenant_id = $1 AND (client_id = ANY($2::uuid[]) OR related_client_id = ANY($2::uuid[]))`,
    [clientIds],
  );
  // A note, comment or task on a lead too stays with the lead; tasks belong to the work module
  await releaseTasks(db, tenantId, clientIds);
  for (const table of ['interactions', 'comments']) {
    await run(
      `UPDATE ${table} SET client_id = NULL
        WHERE tenant_id = $1 AND client_id = ANY($2::uuid[]) AND lead_id IS NOT NULL`,
      [clientIds],
    );
    await run(
      `DELETE FROM ${table} WHERE tenant_id = $1 AND client_id = ANY($2::uuid[])`,
      [clientIds],
    );
  }
  await unlinkLeadsFrom(db, tenantId, clientIds);
  await run(
    `DELETE FROM clients WHERE tenant_id = $1 AND id = ANY($2::uuid[])`,
    [clientIds],
  );
  const gone = new Set(clientIds);
  return {
    applications: applications.length,
    touched: touched.map((row) => row.id).filter((id) => !gone.has(id)),
  };
}
