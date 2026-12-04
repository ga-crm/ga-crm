import type { EntityManager } from 'typeorm';
import { forbidden, notFound } from '../../../common/errors.js';
import { isId } from '../../../common/pagination.js';
import { Permission } from '../../../common/rbac.js';
import type { Actor, Scope } from '../../../common/rbac.js';
import type { Import, ImportKind } from './import.entities.js';
import { findImport, findOwnedImport } from './import.queries.js';

export function scopeOf(actor: Actor): Scope {
  if (!actor.tenantId) throw forbidden();
  return { tenantId: actor.tenantId };
}

/** Starting, sending, validating and confirming an import of this kind. */
export const permissionFor = (kind: ImportKind) =>
  kind === 'LEADS' ? Permission.LeadsImport : Permission.ImportsUpload;

export function canRead(actor: Actor): boolean {
  return [
    Permission.ImportsUpload,
    Permission.ImportsViewAll,
    Permission.LeadsImport,
  ].some((permission) => actor.permissions.includes(permission));
}

/** IMP-12: your own imports, or everyone's with `imports.view_all`. Anything else looks missing. */
export async function readable(
  actor: Actor,
  id: string,
  db: EntityManager,
): Promise<Import> {
  const scope = scopeOf(actor);
  if (!canRead(actor)) throw forbidden();
  if (!isId(id)) throw notFound();
  const found = await findImport(
    db,
    scope.tenantId,
    id,
    actor.permissions.includes(Permission.ImportsViewAll)
      ? undefined
      : actor.id,
  );
  if (!found) throw notFound();
  return found;
}

/** Section 17.10: writing to an import is for the person who started it. */
export async function owned(
  actor: Actor,
  id: string,
  db: EntityManager,
  lock = false,
): Promise<Import> {
  const scope = scopeOf(actor);
  if (!isId(id)) throw notFound();
  const found = await findOwnedImport(db, scope.tenantId, id, actor.id, lock);
  if (!found) throw notFound();
  return found;
}
