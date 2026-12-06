import type { Me, Role } from '../lib/types'

export const hasPermission = (me: Me | null | undefined, permission: string) => !!me?.permissions.includes(permission)
export const hasRole = (me: Me | null | undefined, role: Role) => !!me?.roles.includes(role)

/**
 * Decided 04/12/2026 (owner): the GA director and Admin run the GA alike (rights, whole-GA view,
 * assigning without approval). Only the product catalogue, AI settings and GA settings stay with
 * the director. The API decides; this only shapes the screens.
 */
export const runsGa = (me: Me | null | undefined) => hasRole(me, 'GAD') || hasRole(me, 'ADMIN')
