import type { Me, Role } from '../lib/types'

export const hasPermission = (me: Me | null | undefined, permission: string) => !!me?.permissions.includes(permission)
export const hasRole = (me: Me | null | undefined, role: Role) => !!me?.roles.includes(role)

/**
 * Decided 04/12/2026 (owner): the GA director and Admin run the GA alike (rights, whole-GA view,
 * assigning without approval). Only the product catalogue, AI settings and GA settings stay with
 * the director. The API decides; this only shapes the screens.
 */
export const runsGa = (me: Me | null | undefined) => hasRole(me, 'GAD') || hasRole(me, 'ADMIN')
/** Decided 17/12/2026 (owner): what only the GA director reads, such as feedback on the platform. */
export const isGaDirector = (me: Me | null | undefined) => !!me?.tenant && hasRole(me, 'GAD')

/**
 * Decided 15/12/2026 (owner): a line manager (UM, BM) sees the leads and clients of their whole
 * line: leads with their contact data and to work on, clients to read with the contact data masked.
 * The API decides; this only shapes the screens.
 */
export const overseesLine = (me: Me | null | undefined) => me?.reach === 'DOWNLINE' && !!me.user.agentCode
