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
 * 29/11/2026: Admin sells too; with an agent code they sit right under the GA director. Decided
 * 17/12/2026 (owner): the roles rank GAD > Admin (AD) > BM > UM > FC, and the Admin has their own
 * level on the tree, AD, between the director and BM (it was FC, then BM on 16/12/2026).
 */
const RANK_OF_ROLE: readonly (readonly [Role, AgentRank])[] = [
  [Role.GAD, 'SUM'],
  [Role.Admin, 'AD'],
  [Role.BM, 'BM'],
  [Role.UM, 'UM'],
  [Role.FC, 'FC'],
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

/**
 * Decided 09/12/2026 (owner): the agent tree is multi-level with the GA director at its head, so
 * every other agent has a direct manager. Only the director's own agent sits at the top, or the
 * first agent of a GA whose director is not on the tree yet, which starts the tree.
 */
export function mayHeadTree(
  code: string,
  directorCode: string | null,
  treeIsEmpty: boolean,
): boolean {
  return directorCode ? code === directorCode : treeIsEmpty;
}
