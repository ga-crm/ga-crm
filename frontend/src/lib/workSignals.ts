import { useQuery } from '@tanstack/react-query'
import { hasRole, runsGa } from '../auth/access'
import { canSeeAssignments } from './nav'
import { queries } from './queries'
import type { Me } from './types'

/**
 * Decided 16/12/2026 (owner, layout B): the numbers the header and the sidebar show, so a person sees
 * at once what needs them. They come from the "Hôm nay" board (TASK-5), whose API already counts within
 * the person's own reach: an agent's own tasks and leads, a line manager's line, the director's GA.
 * Only for people in a GA; the Platform Admin gets none.
 */
export function useWorkSignals(me: Me) {
  const inGa = !!me.tenant
  // The header is always on screen, so it reuses the board for a minute rather than asking on every change
  const today = useQuery({ ...queries.today(), staleTime: 60_000, enabled: inGa })
  const chat = useQuery({ ...queries.chatUnread(), enabled: inGa })
  const notifications = useQuery({ ...queries.notificationsUnread(), enabled: inGa })
  // Decided 16/12/2026 (owner, sidebar layout A): the requests waiting for this person to decide, as
  // the "Duyệt yêu cầu" page lets them: assignments for the director, a supporter also for Admin
  const director = runsGa(me)
  const supportDecider = director || hasRole(me, 'ADMIN')
  const requests = useQuery({ ...queries.assignmentRequests('PENDING'), staleTime: 60_000, enabled: inGa && supportDecider && canSeeAssignments(me) })
  const pending = (requests.data?.items ?? []).filter((request) => (request.kind === 'SUPPORT' ? supportDecider : director))
  return {
    ready: today.isSuccess,
    overdueTasks: today.data?.tasks.overdue.length ?? 0,
    todayTasks: today.data?.tasks.today.length ?? 0,
    // Decided 16/12/2026 (owner): the header's hover cards list the first of them
    overdueTaskItems: today.data?.tasks.overdue ?? [],
    todayTaskItems: today.data?.tasks.today ?? [],
    overdueLeads: today.data?.leads.overdue ?? 0,
    chatUnread: chat.data?.unread ?? 0,
    notificationsUnread: notifications.data?.unread ?? 0,
    pendingRequests: pending.length,
    pendingRequestItems: pending,
  }
}

export type WorkSignals = ReturnType<typeof useWorkSignals>
