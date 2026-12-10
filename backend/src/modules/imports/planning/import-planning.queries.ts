import { IsNull, Not } from 'typeorm';
import type { EntityManager } from 'typeorm';
import { rowsOf } from '../../../core/persistence/sql.js';
import { ImportRow } from '../shared/import.entities.js';
import type { StagedRows } from './import-plan.types.js';

/** The staged rows of one sheet that were read, in file order (a refused row has no data). */
export async function stagedRowsOf(
  db: EntityManager,
  tenantId: string,
  importId: string,
  sheet: string,
): Promise<StagedRows> {
  return (
    await db.getRepository(ImportRow).find({
      where: { tenantId, importId, sheet, data: Not(IsNull()) },
      order: { rowNo: 'ASC' },
      select: { rowNo: true, data: true },
    })
  ).map((row) => ({ rowNo: row.rowNo, data: row.data as unknown }));
}

/** Rows of a sheet settled at the cell stage: refused, and kept with a warning. */
export async function cellStageCounts(
  db: EntityManager,
  tenantId: string,
  importId: string,
  sheet: string,
  firstDataRow: number,
): Promise<{ rejected: number; warnings: number }> {
  const [parsed] = await rowsOf<{ rejected: number; warnings: number }>(
    db,
    `SELECT count(DISTINCT row) FILTER (WHERE severity = 'error')::int AS rejected,
            count(DISTINCT row) FILTER (WHERE severity = 'warning')::int AS warnings
       FROM import_errors
      WHERE tenant_id = $1 AND import_id = $2 AND sheet = $3 AND NOT cross_row AND row >= $4`,
    [tenantId, importId, sheet, firstDataRow],
  );
  return parsed;
}
