import { forbidden } from '../../../common/errors.js';
import type { Actor, Scope } from '../../../common/rbac.js';

/** One's own notifications live in one's GA: an account without one gets 403. */
export function notificationScope(actor: Actor): Scope {
  if (!actor.tenantId) throw forbidden();
  return { tenantId: actor.tenantId };
}
