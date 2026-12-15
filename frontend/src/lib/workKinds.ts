import { AlarmClock, Bell, CalendarClock, ClipboardCheck, MessageCircle, PhoneCall } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import type { MessageKey } from '../i18n'
import type { WorkSignals } from './workSignals'

/** Decided 16/12/2026 (owner): the work counts of the header and the sidebar, each with a hover card. */
export type WorkKind = 'tasks' | 'leads' | 'today' | 'requests' | 'chat' | 'notifications'

/** What each card is about: its heading, its icon and tone, and the list behind it. */
export const WORK_KINDS: Record<WorkKind, { title: MessageKey; to: string; icon: LucideIcon; tone: 'alert' | 'warning' | 'info' }> = {
  tasks: { title: 'header.cardOverdueTasks', to: '/tasks?due=overdue', icon: AlarmClock, tone: 'alert' },
  leads: { title: 'header.cardOverdueLeads', to: '/leads?tab=overdue', icon: PhoneCall, tone: 'warning' },
  today: { title: 'header.cardTodayTasks', to: '/tasks?due=today', icon: CalendarClock, tone: 'info' },
  requests: { title: 'header.cardPendingRequests', to: '/assignment-requests', icon: ClipboardCheck, tone: 'warning' },
  chat: { title: 'header.cardChatUnread', to: '/chat', icon: MessageCircle, tone: 'info' },
  notifications: { title: 'header.cardNotifications', to: '/notifications', icon: Bell, tone: 'info' },
}

/**
 * The count on the header's chat and bell icons; it takes the pointer, with a hit area a little larger
 * than itself, and opens the card on hover (decided 16/12/2026, owner).
 */
export const HEADER_COUNT =
  "absolute top-1.5 right-1 min-w-4.5 cursor-pointer rounded-sm bg-primary px-1 text-center text-[11px] leading-4.5 font-medium text-on-primary tabular-nums before:absolute before:-inset-1.5 before:content-['']"

/** How many items a kind counts, as its header tile or sidebar count shows. */
export function countOfKind(kind: WorkKind, signals: WorkSignals): number {
  if (kind === 'tasks') return signals.overdueTasks
  if (kind === 'leads') return signals.overdueLeads
  if (kind === 'today') return signals.todayTasks
  if (kind === 'requests') return signals.pendingRequests
  if (kind === 'chat') return signals.chatUnread
  return signals.notificationsUnread
}
