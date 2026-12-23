import type { EntityManager } from 'typeorm';
import { rowsOf } from '../../../core/persistence/sql.js';
import { insertRows } from '../../../core/persistence/upsert.js';
import {
  Import,
  ImportError,
  ImportRow,
  ImportStatus,
} from '../shared/import.entities.js';
import type { ImportKind } from '../shared/import.entities.js';

/** IMP-2: this person's unconfirmed imports become FAILED; returns their ids. */
export function failOpenImports(
  db: EntityManager,
  tenantId: string,
  userId: string,
): Promise<{ id: string }[]> {
  return rowsOf<{ id: string }>(
    db,
    `UPDATE imports SET status = $3
      WHERE tenant_id = $1 AND user_id = $2 AND source = 'FILE'
        AND status IN ('PARSING', 'VALIDATED')
      RETURNING id`,
    [tenantId, userId, ImportStatus.Failed],
  );
}

export async function deleteStagedRowsOf(
  db: EntityManager,
  tenantId: string,
  importIds: string[],
): Promise<void> {
  await db.query(
    `DELETE FROM import_rows WHERE tenant_id = $1 AND import_id = ANY($2::uuid[])`,
    [tenantId, importIds],
  );
}

export async function insertImport(
  db: EntityManager,
  values: Partial<Import>,
): Promise<void> {
  await db.getRepository(Import).insert(values);
}

/** Section 18.6: staging. */
export function insertStagedRows(
  db: EntityManager,
  rows: readonly Partial<ImportRow>[],
): Promise<void> {
  return insertRows(db, ImportRow, rows);
}

/** IMP-12: newest first; only `userId`'s when one is given. */
/** Decided 11/12/2026: the history narrowed to one status, kind or uploader. */
export interface ImportFilter {
  userId?: string;
  status?: ImportStatus;
  kind?: ImportKind;
}

export function importsPage(
  db: EntityManager,
  tenantId: string,
  filter: ImportFilter,
  page: number,
  pageSize: number,
): Promise<[Import[], number]> {
  const where = {
    tenantId,
    ...(filter.userId !== undefined && { userId: filter.userId }),
    ...(filter.status !== undefined && { status: filter.status }),
    ...(filter.kind !== undefined && { kind: filter.kind }),
  };
  return db.getRepository(Import).findAndCount({
    where,
    order: { createdAt: 'DESC', id: 'DESC' },
    skip: (page - 1) * pageSize,
    take: pageSize,
  });
}

/** Decided 11/12/2026: everyone who started an import in the GA. */
export async function uploaderIds(
  db: EntityManager,
  tenantId: string,
): Promise<string[]> {
  const rows = await rowsOf<{ userId: string }>(
    db,
    `SELECT DISTINCT user_id AS "userId" FROM imports WHERE tenant_id = $1`,
    [tenantId],
  );
  return rows.map((row) => row.userId);
}

/** Decided 11/12/2026: files waiting for the GA director or Admin. */
export function pendingReviews(
  db: EntityManager,
  tenantId: string,
): Promise<number> {
  return db
    .getRepository(Import)
    .countBy({ tenantId, status: ImportStatus.PendingReview });
}

/** How many errors, warnings and skipped rows an import holds. */
export async function problemTotals(
  db: EntityManager,
  tenantId: string,
  importId: string,
): Promise<{ errors: number; warnings: number; skipped: number }> {
  const [counts] = await rowsOf<{
    errors: number;
    warnings: number;
    skipped: number;
  }>(
    db,
    `SELECT count(*) FILTER (WHERE severity = 'error')::int AS errors,
            count(*) FILTER (WHERE severity = 'warning')::int AS warnings,
            count(*) FILTER (WHERE severity = 'skipped')::int AS skipped
       FROM import_errors WHERE tenant_id = $1 AND import_id = $2`,
    [tenantId, importId],
  );
  return counts;
}

/** DATA-7: one page of an import's errors, by sheet and row. */
export function importErrorsPage(
  db: EntityManager,
  where: {
    tenantId: string;
    importId: string;
    sheet?: string;
    severity?: 'error' | 'warning' | 'skipped';
  },
  page: number,
  pageSize: number,
): Promise<[ImportError[], number]> {
  return db.getRepository(ImportError).findAndCount({
    where,
    order: { sheet: 'ASC', row: 'ASC', id: 'ASC' },
    skip: (page - 1) * pageSize,
    take: pageSize,
  });
}

/** IMP-10: every error of an import, by sheet and row. */
export function importErrorsOf(
  db: EntityManager,
  tenantId: string,
  importId: string,
): Promise<ImportError[]> {
  return db.getRepository(ImportError).find({
    where: { tenantId, importId },
    order: { sheet: 'ASC', row: 'ASC', id: 'ASC' },
  });
}
