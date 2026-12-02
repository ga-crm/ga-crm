import { Role } from '../../../common/rbac.js';
import type { AgentRank } from '../shared/agent.constants.js';

/** The fields of the agent form that may be blank. */
export const OPTIONAL_FIELDS = [
  'gender',
  'dob',
  'phone',
  'endDate',
  'officeCode',
] as const;

/**
 * The tree rank of an account added by hand, from its highest agent role (ROLE-2). Decided
 * 29/11/2026: Admin sells too; with an agent code they sit right under the GA director as FC.
 */
const RANK_OF_ROLE: readonly (readonly [Role, AgentRank])[] = [
  [Role.GAD, 'SUM'],
  [Role.BM, 'BM'],
  [Role.UM, 'UM'],
  [Role.FC, 'FC'],
  [Role.Admin, 'FC'],
];

/** ROLE-2: the rank of the highest agent role, or nothing for an account with none. */
export function rankOfRoles(roles: readonly string[]): AgentRank | undefined {
  return RANK_OF_ROLE.find(([role]) => roles.includes(role))?.[1];
}

/** An account whose place on the tree comes from Admin alone, not from an agent role. */
export function adminOnly(roles: readonly string[]): boolean {
  return (
    roles.includes(Role.Admin) &&
    !RANK_OF_ROLE.some(([role]) => role !== Role.Admin && roles.includes(role))
  );
}
