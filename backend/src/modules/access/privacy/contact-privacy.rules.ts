import { Role } from '../../../common/rbac.js';
import type { Actor } from '../../../common/rbac.js';

/**
 * PDP-3, changed 09/12/2026 (owner): the GA director sees the contact data of every customer of
 * the GA, so they can keep watch over what the agents are doing. Admin, line managers and other
 * agents still do not.
 */
export function seesEveryContact(actor: Pick<Actor, 'roles'>): boolean {
  return actor.roles.includes(Role.GAD);
}

/**
 * PDP-3, changed 03/12/2026 (owner): a customer's contact data (phone, email, home phone, address;
 * lead or client) is only for the agent who looks after that customer. Everyone in the CRM sells,
 * so nobody sees another seller's customers' numbers: line managers, Admin and other agents get
 * them masked from the API, in files and in search. Changed 09/12/2026: the GA director sees them
 * all (`seesEveryContact`).
 */
export function seesPhoneOf(
  actor: Pick<Actor, 'roles' | 'agentCode'>,
  ownerCodes: readonly (string | null | undefined)[],
): boolean {
  if (seesEveryContact(actor)) return true;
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
