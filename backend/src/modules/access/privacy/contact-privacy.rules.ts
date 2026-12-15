import { Role } from '../../../common/rbac.js';
import type { Actor } from '../../../common/rbac.js';

/**
 * PDP-3, changed 09/12/2026 (owner): the GA director sees the contact data of every customer of
 * the GA, so they can keep watch over what the agents are doing. Others see less: lines below and
 * `seesClientContactOf`.
 */
export function seesEveryContact(actor: Pick<Actor, 'roles'>): boolean {
  return actor.roles.includes(Role.GAD);
}

/**
 * PDP-3, changed 03/12/2026 (owner): a customer's contact data (phone, email, home phone, address;
 * lead or client) is only for the agent who looks after that customer. Everyone in the CRM sells,
 * so nobody sees another seller's customers' numbers: line managers, Admin and other agents get
 * them masked from the API, in files and in search. Changed 09/12/2026: the GA director sees them
 * all (`seesEveryContact`). Changed 15/12/2026 (owner): a line manager (UM, BM) sees the contact
 * data of the leads of their line; `line` is that line (`AccessService.lineCodes`). Clients follow
 * `seesClientContactOf`.
 */
export function seesPhoneOf(
  actor: Pick<Actor, 'roles' | 'agentCode'>,
  ownerCodes: readonly (string | null | undefined)[],
  line: readonly string[] = [],
): boolean {
  if (seesEveryContact(actor)) return true;
  if (!actor.agentCode) return false;
  return ownerCodes.some(
    (code) => !!code && (code === actor.agentCode || line.includes(code)),
  );
}

/**
 * PDP-3, changed 15/12/2026 (owner): a client's contact data (phone, email, home phone, address,
 * the policy's contact address) also reaches Admin, who sees every client, and a line manager for
 * the clients of their line (`line`, the reach's codes). Not the care note, which stays with
 * `seesPhoneOf` (decided 06/12/2026), and not the contact data of leads.
 */
export function seesClientContactOf(
  actor: Pick<Actor, 'roles' | 'agentCode'>,
  ownerCodes: readonly (string | null | undefined)[],
  line: readonly string[],
): boolean {
  return actor.roles.includes(Role.Admin) || seesPhoneOf(actor, ownerCodes, line);
}

/**
 * CUS-5 as changed 27/11/2026: who has clients to see. Every role sells: the GA director and Admin
 * see every client (Admin with the contact data since 15/12/2026), anyone else the clients they look after, by their
 * agent code. Not `reach`, which is about the agent tree: Admin's reach stays NONE.
 */
export function hasClientBook(
  actor: Pick<Actor, 'roles' | 'agentCode'>,
): boolean {
  return (
    actor.roles.includes(Role.GAD) ||
    actor.roles.includes(Role.Admin) ||
    !!actor.agentCode
  );
}
