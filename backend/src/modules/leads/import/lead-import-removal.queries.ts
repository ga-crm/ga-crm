import type { EntityManager } from 'typeorm';
import { rowsOf } from '../../../core/persistence/sql.js';

/**
 * Decided 11/12/2026 (owner): the leads one written lead file created, deleted for good with what
 * hangs on them (notes, comments, history, tasks, supporters follow by ON DELETE CASCADE), so the
 * uploader can send the file again with the same phones. A lead the file created carries
 * `origin = 'IMPORT'`, its uploader and the commit's time, which every batch of one import shares
 * (`imports.committed_at`). Leads the file only updated are kept as they are.
 */
export async function deleteImportedLeads(
  db: EntityManager,
  tenantId: string,
  created: { at: Date; by: string },
  ids?: readonly string[],
): Promise<string[]> {
  // Decided 11/12/2026: only the leads chosen, when the reviewer deletes part of the file
  const rows = await rowsOf<{ id: string }>(
    db,
    `DELETE FROM leads
      WHERE tenant_id = $1 AND origin = 'IMPORT' AND created_at = $2 AND created_by = $3
        AND ($4::uuid[] IS NULL OR id = ANY($4::uuid[]))
      RETURNING id`,
    [tenantId, created.at, created.by, ids ?? null],
  );
  return rows.map((row) => row.id);
}

export interface ImportedLeadRow {
  id: string;
  full_name: string;
  phone: string;
  assigned_agent_code: string | null;
  notes: number;
  comments: number;
}

const IMPORTED = `l.tenant_id = $1 AND l.origin = 'IMPORT' AND l.created_at = $2 AND l.created_by = $3`;
const HANGING = `
  (SELECT count(*) FROM interactions i WHERE i.tenant_id = l.tenant_id AND i.lead_id = l.id)::int AS notes,
  (SELECT count(*) FROM comments c WHERE c.tenant_id = l.tenant_id AND c.lead_id = l.id)::int AS comments`;

/**
 * Decided 11/12/2026 (owner): what deleting a written lead file takes away, shown before anyone
 * deletes it: a page of the leads it created, with the notes and comments each carries, the
 * totals for the whole file, and every lead's id so the caller counts their tasks (work module).
 */
export async function importedLeadsPage(
  db: EntityManager,
  tenantId: string,
  created: { at: Date; by: string },
  page: { page: number; pageSize: number },
): Promise<{
  items: ImportedLeadRow[];
  ids: string[];
  total: number;
  notes: number;
  comments: number;
}> {
  const params = [tenantId, created.at, created.by];
  const [totals] = await rowsOf<{
    total: number;
    notes: number;
    comments: number;
    ids: string[] | null;
  }>(
    db,
    `SELECT count(*)::int AS total, coalesce(sum(notes), 0)::int AS notes,
            coalesce(sum(comments), 0)::int AS comments, array_agg(id::text) AS ids
       FROM (SELECT l.id, ${HANGING} FROM leads l WHERE ${IMPORTED}) counted`,
    params,
  );
  const items = await rowsOf<ImportedLeadRow>(
    db,
    `SELECT l.id, l.full_name, l.phone, l.assigned_agent_code, ${HANGING}
       FROM leads l WHERE ${IMPORTED}
      ORDER BY l.full_name, l.id LIMIT $4 OFFSET $5`,
    [...params, page.pageSize, (page.page - 1) * page.pageSize],
  );
  return { items, ...totals, ids: totals.ids ?? [] };
}

/** Decided 11/12/2026: how many leads each client has linked (LEAD-32), before it is deleted. */
export async function linkedLeadCounts(
  db: EntityManager,
  tenantId: string,
  clientIds: readonly string[],
): Promise<Map<string, number>> {
  if (clientIds.length === 0) return new Map();
  const rows = await rowsOf<{ id: string; n: number }>(
    db,
    `SELECT client_id AS id, count(*)::int AS n FROM leads
      WHERE tenant_id = $1 AND client_id = ANY($2::uuid[]) GROUP BY client_id`,
    [tenantId, clientIds],
  );
  return new Map(rows.map((row) => [row.id, row.n]));
}

/**
 * Decided 11/12/2026: a client a deleted client file created is gone, so the leads linked to it
 * (LEAD-32) keep their own data and are no longer linked.
 */
export async function unlinkLeadsFrom(
  db: EntityManager,
  tenantId: string,
  clientIds: readonly string[],
): Promise<void> {
  if (clientIds.length === 0) return;
  await db.query(
    `UPDATE leads SET client_id = NULL, link_status = 'NONE', linked_by = NULL, linked_at = NULL
      WHERE tenant_id = $1 AND client_id = ANY($2::uuid[])`,
    [tenantId, clientIds],
  );
}
