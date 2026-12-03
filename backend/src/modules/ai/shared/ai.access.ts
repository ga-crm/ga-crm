import { Role } from '../../../common/rbac.js';
import type { Actor } from '../../../common/rbac.js';

/**
 * Decided 30/11/2026 (Q-M9): only the sales roles' assistant reads CRM data; the administrator's
 * helps with the app only.
 */
export const readsCrm = (actor: Pick<Actor, 'roles'>): boolean =>
  [Role.GAD, Role.BM, Role.UM, Role.FC].some((role) =>
    actor.roles.includes(role),
  );
