import { Role } from '../../../common/rbac.js';
import type { Actor } from '../../../common/rbac.js';

/**
 * Decided 27/11/2026: a customer's phone (lead or client) is for whoever looks after the customer
 * and for the GA director, nobody else; everyone else gets it masked from the API.
 */
export function seesPhoneOf(
  actor: Pick<Actor, 'roles' | 'agentCode'>,
  ownerCodes: readonly (string | null | undefined)[],
): boolean {
  if (actor.roles.includes(Role.GAD)) return true;
  return !!actor.agentCode && ownerCodes.includes(actor.agentCode);
}

/**
 * CUS-5 as changed 27/11/2026: who has clients to see. Every role sells: the GA director and Admin
 * see every client (Admin without the phone), anyone else the clients they look after, by their
 * agent code. Not `reach`, which is about the agent tree: Admin's reach stays NONE.
 */
export function hasClientBook(actor: Pick<Actor, 'roles' | 'agentCode'>): boolean {
  return (
    actor.roles.includes(Role.GAD) ||
    actor.roles.includes(Role.Admin) ||
    !!actor.agentCode
  );
}
