import type { EntityManager } from 'typeorm';
import { rowsOf } from '../../../core/persistence/sql.js';
import type { ImportProgress } from '../shared/import.entities.js';

/** The staged row numbers of an import, with the sheet and key of each. */
export function stagedRowKeys(
  db: EntityManager,
  tenantId: string,
  importId: string,
): Promise<{ sheet: string; key: string; row_no: number }[]> {
  return rowsOf<{
    sheet: string;
    key: string;
    row_no: number;
  }>(
    db,
    `SELECT sheet, key, row_no FROM import_rows
      WHERE tenant_id = $1 AND import_id = $2 AND data IS NOT NULL`,
    [tenantId, importId],
  );
}

/** The cross-row errors of the preview, replaced by those of the plan that was written. */
export async function deleteCrossRowErrors(
  db: EntityManager,
  tenantId: string,
  importId: string,
): Promise<void> {
  await db.query(
    `DELETE FROM import_errors WHERE tenant_id = $1 AND import_id = $2 AND cross_row`,
    [tenantId, importId],
  );
}

/** Batched writes that have not moved since `before`, in every GA. */
export function stalledImports(
  db: EntityManager,
  before: Date,
): Promise<{ id: string; tenant_id: string }[]> {
  return rowsOf<{ id: string; tenant_id: string }>(
    db,
    `SELECT id, tenant_id FROM imports WHERE status = 'COMMITTING' AND updated_at < $1`,
    [before],
  );
}

/** Closes a stalled write as it stands; nothing when another run closed it first. */
export async function closeStalledImport(
  db: EntityManager,
  tenantId: string,
  id: string,
): Promise<
  | {
      user_id: string;
      file_name: string;
      kind: string;
      progress: ImportProgress | null;
    }
  | undefined
> {
  const [item] = await rowsOf<{
    user_id: string;
    file_name: string;
    kind: string;
    progress: ImportProgress | null;
  }>(
    db,
    `UPDATE imports SET status = 'COMMITTED'
      WHERE tenant_id = $1 AND id = $2 AND status = 'COMMITTING'
      RETURNING user_id, file_name, kind, progress`,
    [tenantId, id],
  );
  return item;
}

/** The checkpoint of a batched write (G7 stage 3): the plan of the first attempt, as text. */
export interface Checkpoint {
  plan: string;
  failed_steps: number[];
  cycles: number;
}

export async function findCheckpoint(
  db: EntityManager,
  tenantId: string,
  importId: string,
): Promise<Checkpoint | undefined> {
  const [row] = await rowsOf<Checkpoint>(
    db,
    `SELECT plan::text AS plan, failed_steps, cycles FROM import_checkpoints
      WHERE tenant_id = $1 AND import_id = $2`,
    [tenantId, importId],
  );
  return row;
}

export async function insertCheckpoint(
  db: EntityManager,
  tenantId: string,
  importId: string,
  plan: string,
): Promise<void> {
  await db.query(
    `INSERT INTO import_checkpoints (tenant_id, import_id, plan) VALUES ($1, $2, $3::jsonb)`,
    [tenantId, importId, plan],
  );
}

/** A step whose batch failed and was reported; a retry counts it as failed again. */
export async function addFailedStep(
  db: EntityManager,
  tenantId: string,
  importId: string,
  step: number,
): Promise<void> {
  await db.query(
    `UPDATE import_checkpoints SET failed_steps = array_append(failed_steps, $3)
      WHERE tenant_id = $1 AND import_id = $2`,
    [tenantId, importId, step],
  );
}

export async function saveCycles(
  db: EntityManager,
  tenantId: string,
  importId: string,
  cycles: number,
): Promise<void> {
  await db.query(
    `UPDATE import_checkpoints SET cycles = $3 WHERE tenant_id = $1 AND import_id = $2`,
    [tenantId, importId, cycles],
  );
}

/** The checkpoint goes with the staging rows once the import is written or closed. */
export async function deleteCheckpoint(
  db: EntityManager,
  tenantId: string,
  importId: string,
): Promise<void> {
  await db.query(
    `DELETE FROM import_checkpoints WHERE tenant_id = $1 AND import_id = $2`,
    [tenantId, importId],
  );
}
