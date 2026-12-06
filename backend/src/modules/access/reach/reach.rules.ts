import { Role } from '../../../common/rbac.js';
import type { Reach } from '../../../common/rbac.js';

/** SCOPE-1 + ROLE-1: the widest role wins. Decided 04/12/2026: Admin sees the GA as the director does. */
export function resolveReach(roles: readonly Role[]): Reach {
  if (roles.includes(Role.GAD) || roles.includes(Role.Admin)) return 'TENANT';
  if (roles.some((role) => role === Role.UM || role === Role.BM))
    return 'DOWNLINE';
  if (roles.includes(Role.FC)) return 'OWN';
  return 'NONE';
}
