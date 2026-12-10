import type { EntityManager } from 'typeorm';
import { insertRows } from '../../../core/persistence/upsert.js';
import { Import, ImportError } from './import.entities.js';
import type { NewError } from './import.types.js';

/** An import of the GA; only `userId`'s when one is given. */
export function findImport(
  db: EntityManager,
  tenantId: string,
  id: string,
  userId?: string,
): Promise<Import | null> {
  return db.getRepository(Import).findOneBy({
    id,
    tenantId,
    ...(userId !== undefined && { userId }),
  });
}

/** An import started by `userId`, locked for the rest of the transaction when asked. */
export function findOwnedImport(
  db: EntityManager,
  tenantId: string,
  id: string,
  userId: string,
  lock: boolean,
): Promise<Import | null> {
  const query = db
    .getRepository(Import)
    .createQueryBuilder('item')
    .where(
      'item.id = :id AND item.tenantId = :tenantId AND item.userId = :userId',
      { id, tenantId, userId },
    );
  // Locked, so a double click or a retry cannot change the same import twice at once
  if (lock) query.setLock('pessimistic_write');
  return query.getOne();
}

/** Decided 11/12/2026: any import of the GA, locked, for the person reviewing it. */
export function lockedImport(
  db: EntityManager,
  tenantId: string,
  id: string,
): Promise<Import | null> {
  return db
    .getRepository(Import)
    .createQueryBuilder('item')
    .where('item.id = :id AND item.tenantId = :tenantId', { id, tenantId })
    .setLock('pessimistic_write')
    .getOne();
}

/** An import the caller knows exists (a batched write reading the import it claimed). */
export function importOrFail(
  db: EntityManager,
  tenantId: string,
  id: string,
): Promise<Import> {
  return db.getRepository(Import).findOneByOrFail({ id, tenantId });
}

export async function updateImport(
  db: EntityManager,
  tenantId: string,
  id: string,
  values: Partial<Import>,
): Promise<void> {
  await db.getRepository(Import).update({ id, tenantId }, values);
}

export function insertImportErrors(
  db: EntityManager,
  errors: readonly NewError[],
): Promise<void> {
  return insertRows(db, ImportError, errors);
}

/** Section 18.6: staging is cleared once an import is written, cancelled or closed. */
export async function deleteStagedRows(
  db: EntityManager,
  tenantId: string,
  importId: string,
): Promise<void> {
  await db.query(
    `DELETE FROM import_rows WHERE tenant_id = $1 AND import_id = $2`,
    [tenantId, importId],
  );
}
