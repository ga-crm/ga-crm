import { CalendarCheck, CalendarClock, CircleCheck, MessageCircle, Phone, PhoneMissed, Presentation, Users, Video, XCircle } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { t } from '../i18n'
import type { MessageKey } from '../i18n'
import { vietnamDayOf } from './calendarGrid'
import type { CellStatus } from './cellTones'
import type { LeadStage } from './types'

/**
 * Decided 17/12/2026 (owner): "Ghi nhận chăm sóc", which replaces the lead's notes. Mirrors
 * `backend/src/modules/leads/care/care-log.rules.ts`; the API checks the same rules.
 */
export const CARE_KINDS = ['CALL', 'ZALO', 'VIDEO', 'MEETING', 'SEMINAR'] as const
export type CareKind = (typeof CARE_KINDS)[number]
export const CARE_RESULTS = ['NO_ANSWER', 'TALKED', 'APPOINTMENT', 'REFUSED'] as const
export type CareResult = (typeof CARE_RESULTS)[number]
export const NEXT_CONTACT = { TODAY: 0, TOMORROW: 1, DAYS_3: 3, WEEK_1: 7, WEEK_2: 14 } as const
export type NextContact = keyof typeof NEXT_CONTACT
export const NEXT_CONTACT_CHOICES = Object.keys(NEXT_CONTACT) as NextContact[]

const KIND: Record<CareKind, { label: MessageKey; icon: LucideIcon }> = {
  CALL: { label: 'leadCare.kind.CALL', icon: Phone },
  ZALO: { label: 'leadCare.kind.ZALO', icon: MessageCircle },
  VIDEO: { label: 'leadCare.kind.VIDEO', icon: Video },
  MEETING: { label: 'leadCare.kind.MEETING', icon: Users },
  SEMINAR: { label: 'leadCare.kind.SEMINAR', icon: Presentation },
}

const RESULT: Record<CareResult, { tone: CellStatus['tone']; label: MessageKey; icon: LucideIcon }> = {
  NO_ANSWER: { tone: 'amber', label: 'leadCare.result.NO_ANSWER', icon: PhoneMissed },
  TALKED: { tone: 'green', label: 'leadCare.result.TALKED', icon: CircleCheck },
  APPOINTMENT: { tone: 'violet', label: 'leadCare.result.APPOINTMENT', icon: CalendarCheck },
  REFUSED: { tone: 'red', label: 'leadCare.result.REFUSED', icon: XCircle },
}

const NEXT_LABEL: Record<NextContact, MessageKey> = {
  TODAY: 'leadCare.next.TODAY',
  TOMORROW: 'leadCare.next.TOMORROW',
  DAYS_3: 'leadCare.next.DAYS_3',
  WEEK_1: 'leadCare.next.WEEK_1',
  WEEK_2: 'leadCare.next.WEEK_2',
}

export const isCareKind = (value: string): value is CareKind => (CARE_KINDS as readonly string[]).includes(value)
export const isCareResult = (value: string | null): value is CareResult => value !== null && (CARE_RESULTS as readonly string[]).includes(value)

export const careKindLabel = (kind: string): string => (isCareKind(kind) ? t(KIND[kind].label) : kind)
export const careKindIcon = (kind: string): LucideIcon | undefined => (isCareKind(kind) ? KIND[kind].icon : undefined)
export const careResultStatus = (result: CareResult): CellStatus => ({ ...RESULT[result], label: t(RESULT[result].label) })
export const careResultLabel = (result: CareResult): string => t(RESULT[result].label)

export const careKindStatus = (kind: CareKind): CellStatus => ({ tone: 'blue', label: t(KIND[kind].label), icon: KIND[kind].icon })
export const nextContactStatus = (choice: NextContact): CellStatus => ({ tone: 'blue', label: t(NEXT_LABEL[choice]), icon: CalendarClock })

function plusDays(day: string, days: number): string {
  return new Date(Date.parse(`${day}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10)
}

/** Rule 13: the last day of the span; a Sunday moves to Monday. */
export function dueDayOf(choice: NextContact, today: string): string {
  const day = plusDays(today, NEXT_CONTACT[choice])
  return new Date(`${day}T00:00:00Z`).getUTCDay() === 0 ? plusDays(day, 1) : day
}

export const todayInVietnam = () => vietnamDayOf(new Date())

/** Rule 12: a refusal, or a lead already issued or lost, needs no next contact. */
export const needsNextContact = (result: CareResult | '', stage: LeadStage) => result !== 'REFUSED' && stage !== 'ISSUED' && stage !== 'LOST'

/**
 * Rule 11, as the API applies it (`leadChangesOf` in care-log.rules.ts): what a result changes on the
 * lead by itself. Decided 20/12/2026 (owner, way B): the care form says it; the interest, the care
 * result and the stage are chosen in "Cập nhật trạng thái".
 */
export function careEffectOf(result: CareResult | '', lead: { interest: string | null; stage: LeadStage }): { interest?: string; stage?: LeadStage } {
  if (result === 'NO_ANSWER') return lead.interest ? {} : { interest: 'NOT_REACHED' }
  if (result === 'APPOINTMENT') return lead.stage === 'NEW' || lead.stage === 'CONTACTED' ? { stage: 'APPOINTMENT' } : {}
  if (result === 'REFUSED') return lead.interest === 'NOT_INTERESTED' ? {} : { interest: 'NOT_INTERESTED' }
  return {}
}

/** "Thứ Tư 24/12/2026", the day a choice falls on. */
export function dayLabel(day: string): string {
  const date = new Date(`${day}T00:00:00Z`)
  const weekday = new Intl.DateTimeFormat('vi-VN', { weekday: 'long', timeZone: 'UTC' }).format(date)
  return `${weekday.charAt(0).toUpperCase()}${weekday.slice(1)} ${day.split('-').reverse().join('/')}`
}

/** Rule 9: written more than 2 hours after it happened shows how late it was written. */
export function writtenLate(occurredAt: string, createdAt: string | undefined): string | null {
  if (!createdAt) return null
  const hours = (new Date(createdAt).getTime() - new Date(occurredAt).getTime()) / 3_600_000
  if (hours <= 2) return null
  return hours < 24 ? t('leadCare.writtenHours', { count: Math.floor(hours) }) : t('leadCare.writtenDays', { count: Math.floor(hours / 24) })
}

/**
 * Decided 20/12/2026 (owner): a lead past "Mới" was contacted, so it must have a contact logged; one its
 * agent holds that has none is flagged until a care entry logs it (backend `isUnlogged`).
 */
export const isUnlogged = (lead: { stage: string; lastContactAt: string | null; assignedAgentCode?: string | null }): boolean =>
  !lead.lastContactAt && lead.stage !== 'NEW' && lead.stage !== 'LOST' && lead.assignedAgentCode !== null
