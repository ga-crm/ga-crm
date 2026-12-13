import { DEFAULT_APPEARANCE, Permission, Role } from '../../../common/rbac.js';
import type { Actor, ConfigurableRole, Grants } from '../../../common/rbac.js';
import { resolveReach } from '../reach/reach.rules.js';

/**
 * Decided 04/12/2026 (owner): the GA director and Admin run the GA alike: the same permissions, the
 * whole GA in view, and they assign leads and clients outright, without an approval. Contact data
 * still reaches only the agent who looks after the customer (PDP-3).
 */
export const runsGa = (actor: Pick<Actor, 'roles'>): boolean =>
  actor.roles.includes(Role.GAD) || actor.roles.includes(Role.Admin);

/**
 * Decided 04/12/2026 (owner): the setups only the GA director makes. The AI settings are a
 * permission; the product catalogue and the GA settings check the role (`directsGa`).
 */
export const DIRECTOR_ONLY_PERMISSIONS: readonly Permission[] = [
  Permission.AiManage,
];

/**
 * Decided 11/12/2026 (owner): what only the people running the GA hold. A grant to a line role is
 * dropped, so the permissions page cannot hand it out: reviewing staff files, and importing the
 * agent tree (staff no longer import agents at all, AGT-4).
 *
 * Decided 13/12/2026 (owner): each agent manages only their own data, so whatever opens the data of
 * the whole GA, or other people's accounts, stays with the GA director and Admin too: managing
 * accounts (email, password, roles), every lead, every agent's report figures, every file, a file
 * written for the whole GA, and the agent tree.
 */
export const RUNNER_ONLY_PERMISSIONS: readonly Permission[] = [
  Permission.ImportsReview,
  Permission.ImportsAgentTree,
  Permission.UsersManage,
  Permission.LeadsManage,
  Permission.ReportsViewAll,
  Permission.ImportsViewAll,
  Permission.ImportsTenantWide,
  Permission.AgentsEditTree,
];

/** Decided 04/12/2026: the product catalogue and the GA settings stay with the GA director. */
export const directsGa = (actor: Pick<Actor, 'roles'>): boolean =>
  actor.roles.includes(Role.GAD);

/**
 * PERM-2: grants of a newly created tenant. Decided 04/12/2026: Admin left the matrix (it holds
 * what the director holds), and line managers no longer assign leads (leads.assign_line).
 */
export const DEFAULT_GRANTS: Grants = {
  [Role.BM]: [Permission.ImportsUpload, Permission.AiUse],
  [Role.UM]: [Permission.ImportsUpload, Permission.AiUse],
  [Role.FC]: [Permission.ImportsUpload, Permission.AiUse],
};

/**
 * ROLE-1 + section 4.2: union of all role grants. The GA director always holds every permission,
 * and since 04/12/2026 Admin every one but the director's own setups.
 */
export function resolvePermissions(
  roles: readonly Role[],
  grants: Grants,
): Permission[] {
  if (roles.includes(Role.GAD)) return Object.values(Permission);
  const permissions = new Set<Permission>();
  if (roles.includes(Role.Admin))
    for (const permission of Object.values(Permission))
      if (!DIRECTOR_ONLY_PERMISSIONS.includes(permission))
        permissions.add(permission);
  for (const role of roles) {
    for (const permission of grants[role as ConfigurableRole] ?? [])
      if (!RUNNER_ONLY_PERMISSIONS.includes(permission))
        permissions.add(permission);
  }
  return [...permissions];
}

/**
 * Another user as the API would see them, for checks made on their behalf (who may be mentioned,
 * who gets a manager's summary). The caller has already checked the user is ACTIVE.
 */
export function actorOf(
  user: {
    id: string;
    email: string;
    name: string;
    tenantId: string | null;
    roles: readonly string[];
    agentCode?: string | null;
  },
  grants: Grants,
): Actor {
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    tenantId: user.tenantId,
    roles: user.roles as Role[],
    agentCode: user.agentCode ?? undefined,
    permissions: resolvePermissions(user.roles as Role[], grants),
    reach: resolveReach(user.roles as Role[]),
    appearance: DEFAULT_APPEARANCE,
  };
}
