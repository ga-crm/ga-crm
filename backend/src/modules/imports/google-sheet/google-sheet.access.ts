import { forbidden } from '../../../common/errors.js';
import { Permission } from '../../../common/rbac.js';
import type { Actor, Scope } from '../../../common/rbac.js';
import { scopeOf } from '../shared/import.access.js';
import type { SheetKind } from './google-sheet.types.js';

/**
 * What the person setting the sync up must be able to do, then and at every run: the GA director
 * and Admin, who review imports (`imports.review`).
 */
const PERMISSIONS: Readonly<Record<SheetKind, readonly Permission[]>> = {
  LEADS: [
    Permission.ImportsReview,
    Permission.LeadsImport,
    Permission.LeadsManage,
  ],
  CLIENTS: [Permission.ImportsReview, Permission.ImportsUpload],
};

export const maySync = (
  actor: Pick<Actor, 'permissions'>,
  kind: SheetKind,
): boolean =>
  PERMISSIONS[kind].every((item) => actor.permissions.includes(item));

export function assertSyncs(actor: Actor, kind: SheetKind): Scope {
  if (!maySync(actor, kind)) throw forbidden();
  return scopeOf(actor);
}
