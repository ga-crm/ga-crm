import { DEFAULT_APPEARANCE, Permission, Role } from '../../../common/rbac.js';
import type {
  Actor,
  ConfigurableRole,
  Grants,
} from '../../../common/rbac.js';
import { resolveReach } from '../reach/reach.rules.js';

/** PERM-2: grants of a newly created tenant. */
export const DEFAULT_GRANTS: Grants = {
  // Decided 26/11/2026: Admin also holds what Marketing held (leads, campaigns, reports)
  [Role.Admin]: [
    Permission.UsersManage,
    Permission.AgentsViewAll,
    Permission.AgentsEditTree,
    Permission.ImportsUpload,
    Permission.ImportsAgentTree,
    Permission.ImportsTenantWide,
    Permission.ImportsViewAll,
    Permission.LeadsManage,
    Permission.LeadsImport,
    Permission.CampaignsManage,
    Permission.ReportsViewAll,
    Permission.CatalogManage,
    // Decided 29/11/2026: Admin sells too, so they get the assistant like the other agents
    Permission.AiUse,
  ],
  [Role.BM]: [Permission.ImportsUpload, Permission.AiUse, Permission.LeadsAssignLine],
  [Role.UM]: [Permission.ImportsUpload, Permission.AiUse, Permission.LeadsAssignLine],
  [Role.FC]: [Permission.ImportsUpload, Permission.AiUse],
};

/** ROLE-1 + section 4.2: union of all role grants; the GA director always holds every permission. */
export function resolvePermissions(
  roles: readonly Role[],
  grants: Grants,
): Permission[] {
  if (roles.includes(Role.GAD)) return Object.values(Permission);
  const permissions = new Set<Permission>();
  for (const role of roles) {
    for (const permission of grants[role as ConfigurableRole] ?? [])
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
