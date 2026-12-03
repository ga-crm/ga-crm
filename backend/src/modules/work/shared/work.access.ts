import { forbidden } from '../../../common/errors.js';
import type { Actor, Scope } from '../../../common/rbac.js';

/** Tasks, "Hôm nay" and the calendar belong to a GA: an account without one gets 403. */
export function workScope(actor: Actor): Scope {
  if (!actor.tenantId) throw forbidden();
  return { tenantId: actor.tenantId };
}
