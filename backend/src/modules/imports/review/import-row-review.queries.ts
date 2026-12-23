import type { EntityManager } from 'typeorm';
import { rowsOf } from '../../../core/persistence/sql.js';

export interface StagedRowView {
  id: string;
  row_no: number;
  cells: unknown[] | null;
  read: boolean;
}

/**
 * Decided 11/12/2026: a page of the staged rows of a sheet, or only those with a problem.
 * `problemRows` counts those either way, for the filter (decided 23/12/2026).
 */
export async function stagedRowsPage(
  db: EntityManager,
  tenantId: string,
  importId: string,
  query: { sheet: string; problems: boolean; page: number; pageSize: number },
): Promise<{ items: StagedRowView[]; total: number; problemRows: number }> {
  const staged = `r.tenant_id = $1 AND r.import_id = $2 AND r.sheet = $3`;
  const hasProblem = `EXISTS (
      SELECT 1 FROM import_errors e
       WHERE e.tenant_id = r.tenant_id AND e.import_id = r.import_id
         AND e.sheet = r.sheet AND e.row = r.row_no AND e.severity <> 'skipped')`;
  const params = [tenantId, importId, query.sheet];
  const [counts] = await rowsOf<{ rows: number; problem_rows: number }>(
    db,
    `SELECT count(*)::int AS rows,
            count(*) FILTER (WHERE ${hasProblem})::int AS problem_rows
       FROM import_rows r WHERE ${staged}`,
    params,
  );
  const items = await rowsOf<StagedRowView>(
    db,
    `SELECT r.id, r.row_no, r.cells, r.data IS NOT NULL AS read FROM import_rows r
      WHERE ${staged}${query.problems ? ` AND ${hasProblem}` : ''}
      ORDER BY r.row_no LIMIT $4 OFFSET $5`,
    [...params, query.pageSize, (query.page - 1) * query.pageSize],
  );
  return {
    items,
    total: query.problems ? counts.problem_rows : counts.rows,
    problemRows: counts.problem_rows,
  };
}

/** The problems of these rows of a sheet, cell stage and plan alike. */
export function rowProblems(
  db: EntityManager,
  tenantId: string,
  importId: string,
  sheet: string,
  rows: readonly number[],
): Promise<
  {
    row: number;
    column: string | null;
    code: string;
    message_vi: string;
    severity: string;
  }[]
> {
  return rowsOf(
    db,
    `SELECT row, "column", code, message_vi, severity FROM import_errors
      WHERE tenant_id = $1 AND import_id = $2 AND sheet = $3 AND row = ANY($4::int[])
      ORDER BY row, id`,
    [tenantId, importId, sheet, rows],
  );
}

/** One staged row of an import, locked. */
export async function lockedStagedRow(
  db: EntityManager,
  tenantId: string,
  importId: string,
  rowId: string,
): Promise<
  | { id: string; sheet: string; row_no: number; cells: unknown[] | null }
  | undefined
> {
  const [row] = await rowsOf<{
    id: string;
    sheet: string;
    row_no: number;
    cells: unknown[] | null;
  }>(
    db,
    `SELECT id, sheet, row_no, cells FROM import_rows
      WHERE tenant_id = $1 AND import_id = $2 AND id = $3 FOR UPDATE`,
    [tenantId, importId, rowId],
  );
  return row;
}

/** A staged row and the cell-stage problems of its line (the plan's are worked out again). */
export async function dropStagedRow(
  db: EntityManager,
  tenantId: string,
  importId: string,
  row: { id: string; sheet: string; row_no: number },
): Promise<void> {
  await db.query(
    `DELETE FROM import_rows WHERE tenant_id = $1 AND import_id = $2 AND id = $3`,
    [tenantId, importId, row.id],
  );
  await db.query(
    `DELETE FROM import_errors
      WHERE tenant_id = $1 AND import_id = $2 AND sheet = $3 AND row = $4 AND NOT cross_row`,
    [tenantId, importId, row.sheet, row.row_no],
  );
}
