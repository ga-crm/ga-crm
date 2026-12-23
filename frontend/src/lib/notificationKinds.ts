import { AlarmClock, AtSign, Bell, CalendarClock, CalendarX2, ClipboardCheck, FileText, FileUp, Gift, Handshake, ListChecks, MessageCircle, MessageSquareHeart, MessageSquareText, Package, PhoneCall, Sheet, Sparkles, TrendingUp, UserCheck, UserPlus, UserX } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import type { CellTone } from './cellTones'
import { vietnamToday } from './reportPeriods'
import type { NoticeGroup, NotificationItem } from './types'

/**
 * Decided 16/12/2026 (owner): a notice shows its group's hue, the `--color-group-*` of the menu group
 * it belongs with, on a pale tile behind its icon, as the sidebar does in layout A.
 */
export const GROUP_HUE: Record<NoticeGroup, string> = {
  sales: 'var(--color-group-sales)',
  work: 'var(--color-group-work)',
  team: 'var(--color-group-team)',
  review: 'var(--color-group-oversight)',
  comms: 'var(--color-group-comms)',
}

/** The filter chip of each group, in the table tone nearest its hue. */
export const GROUP_TONE: Record<NoticeGroup, CellTone> = {
  sales: 'green',
  work: 'teal',
  team: 'amber',
  review: 'orange',
  comms: 'violet',
}

const ICONS: Record<string, LucideIcon> = {
  LEAD_ASSIGNED: UserPlus,
  LEAD_SUPPORT: Handshake,
  LEAD_COMMENT: MessageSquareText,
  CLIENT_COMMENT: MessageSquareText,
  TEAM_COMMENT: MessageSquareText,
  MENTION: AtSign,
  CHAT_MENTION: AtSign,
  CHAT_UNREAD: MessageCircle,
  LEAD_DEADLINE_SOON: AlarmClock,
  TEAM_OVERDUE: AlarmClock,
  LEAD_CARE_DUE: CalendarClock,
  TEAM_CARE_DUE: CalendarClock,
  LEAD_NEXT_MISSED: CalendarX2,
  TEAM_NEXT_MISSED: CalendarX2,
  APPOINTMENT_SOON: CalendarClock,
  TASK_DUE: ListChecks,
  TASKS_OVERDUE: ListChecks,
  CLIENT_ASSIGNED: UserPlus,
  CLIENT_SIGNALS: Gift,
  TEAM_CONTACT: PhoneCall,
  TEAM_CLIENT: FileText,
  ASSIGN_REQUESTED: ClipboardCheck,
  ASSIGN_DECIDED: ClipboardCheck,
  IMPORT_REVIEW: FileUp,
  SHEET_SYNC: Sheet,
  PRODUCT_CODES_PENDING: Package,
  INVITE_ACCEPTED: UserCheck,
  FORM_REREGISTERED: FileText,
  DEPARTED_WORK: UserX,
  AI_AUTOMATION: Sparkles,
  FEEDBACK_NEW: MessageSquareHeart,
}

/** The icon of a notice: what happened, a new lead, a move, a drop. */
export function noticeIcon(item: NotificationItem): LucideIcon {
  if (item.type === 'TEAM_LEAD') return item.data.kind === 'LEAD_STAGE' ? TrendingUp : item.data.kind === 'LEAD_DROPPED' ? UserX : UserPlus
  return ICONS[item.type] ?? Bell
}

export type DaySection = 'today' | 'yesterday' | 'earlier'

/** Decided 16/12/2026 (owner): the list reads by Vietnam day: today, yesterday, before. */
export function daySection(createdAt: string, now: number): DaySection {
  const day = vietnamToday(new Date(createdAt))
  const today = vietnamToday(new Date(now))
  if (day === today) return 'today'
  return day === vietnamToday(new Date(now - 86_400_000)) ? 'yesterday' : 'earlier'
}

/** The notices in their day sections, newest first as they came. */
export function bySection(items: NotificationItem[], now: number): { section: DaySection; items: NotificationItem[] }[] {
  const sections: { section: DaySection; items: NotificationItem[] }[] = []
  for (const item of items) {
    const section = daySection(item.createdAt, now)
    const last = sections.at(-1)
    if (last?.section === section) last.items.push(item)
    else sections.push({ section, items: [item] })
  }
  return sections
}
