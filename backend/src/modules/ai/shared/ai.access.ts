import { Role } from '../../../common/rbac.js';
import type { Actor } from '../../../common/rbac.js';

/**
 * Decided 30/11/2026 (Q-M9): only the sales roles' assistant reads CRM data. Decided 04/12/2026:
 * Admin holds the director's rights, so its assistant reads the CRM too.
 */
export const readsCrm = (actor: Pick<Actor, 'roles'>): boolean =>
  [Role.GAD, Role.Admin, Role.BM, Role.UM, Role.FC].some((role) =>
    actor.roles.includes(role),
  );
