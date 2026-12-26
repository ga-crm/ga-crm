import { CircleDot, CircleHelp, CircleX, Flame, HandHeart, HeartPulse, PhoneMissed, ShieldCheck, ThumbsDown, Trophy } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import type { BadgeTone } from '../components/ui'
import type { CellStatus, CellTone } from './cellTones'
import { t, tDynamic } from '../i18n'
import type { LeadCatalogue } from './leadOptions'

const INTEREST_TONES: Record<string, BadgeTone> = {
  NOT_REACHED: 'muted',
  UNDETERMINED: 'muted',
  NOT_INTERESTED: 'warning',
  LIFE: 'success',
  HEALTH_CARD: 'info',
}

// Decided 20/12/2026 (owner): the two levels of care, each with a hue of its own; CARING is the old value
const CARE_TONES: Record<string, BadgeTone> = {
  LOW_POTENTIAL: 'info',
  HIGH_POTENTIAL: 'notable',
  CARING: 'info',
  WON: 'success',
  DROPPED: 'danger',
  NOT_INTERESTED: 'warning',
}

export const interestTone = (value: string): BadgeTone => INTEREST_TONES[value] ?? 'muted'
export const careTone = (value: string): BadgeTone => CARE_TONES[value] ?? 'muted'

// Decided 29/11/2026: every status tag carries an icon; a GA's own values get a plain dot
const INTEREST_ICONS: Record<string, LucideIcon> = {
  NOT_REACHED: PhoneMissed,
  UNDETERMINED: CircleHelp,
  NOT_INTERESTED: ThumbsDown,
  LIFE: ShieldCheck,
  HEALTH_CARD: HeartPulse,
}
const CARE_ICONS: Record<string, LucideIcon> = {
  LOW_POTENTIAL: HandHeart,
  HIGH_POTENTIAL: Flame,
  CARING: HandHeart,
  WON: Trophy,
  DROPPED: CircleX,
  NOT_INTERESTED: ThumbsDown,
}
export const interestIcon = (value: string): LucideIcon => INTEREST_ICONS[value] ?? CircleDot
export const careIcon = (value: string): LucideIcon => CARE_ICONS[value] ?? CircleDot

/**
 * Decided 16/12/2026 (owner, table layout B): in a table each value fills its cell with a hue of its own,
 * so life and health-card interest, or caring and won, no longer share a colour. Values that say nothing
 * has happened yet stay white; a GA's own values too, with a plain dot.
 */
const INTEREST_CELLS: Record<string, CellTone> = {
  NOT_REACHED: 'gray',
  UNDETERMINED: 'gray',
  NOT_INTERESTED: 'orange',
  LIFE: 'green',
  HEALTH_CARD: 'teal',
}
const CARE_CELLS: Record<string, CellTone> = {
  LOW_POTENTIAL: 'blue',
  HIGH_POTENTIAL: 'violet',
  CARING: 'blue',
  WON: 'green',
  DROPPED: 'red',
  NOT_INTERESTED: 'orange',
}
export const interestStatus = (value: string, label: string): CellStatus => ({ tone: INTEREST_CELLS[value] ?? 'gray', label, icon: interestIcon(value) })
// The two final outcomes read heavier
export const careStatus = (value: string, label: string): CellStatus => ({ tone: CARE_CELLS[value] ?? 'gray', label, icon: careIcon(value), strong: value === 'WON' || value === 'DROPPED' })

/** Decided 16/12/2026 (owner, form layout B): the GA's interest or care values as chips, coloured as in the list. */
export const leadChoices = (kind: 'interest' | 'care_status', options: { code: string; label: string }[]) =>
  options.map((option) => ({ value: option.code, status: (kind === 'interest' ? interestStatus : careStatus)(option.code, option.label) }))

/** DATA-2: stored as YYYY-MM-DD, shown as dd/mm/yyyy. */
export const showDate = (value?: string | null): string | null => (value ? value.split('-').reverse().join('/') : null)

const VIETNAM_CLOCK = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Ho_Chi_Minh',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
})

/**
 * DATA-2: for `<input type="datetime-local">`, which holds a time without a zone. The app shows
 * Vietnam time everywhere, so the field does too, whatever the computer's own zone is.
 */
export function toLocalInput(value?: string | null): string {
  if (!value) return ''
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return ''
  const part = Object.fromEntries(VIETNAM_CLOCK.formatToParts(date).map(({ type, value: text }) => [type, text]))
  return `${part.year}-${part.month}-${part.day}T${part.hour}:${part.minute}`
}

/** The reverse of toLocalInput: what was typed is Vietnam time (UTC+7, no daylight saving). */
export function fromLocalInput(value: string): string {
  return new Date(`${value.slice(0, 16)}:00+07:00`).toISOString()
}

/** LEAD-20: a history value in words: labels for codes, names for agents. */
export function historyValue(field: string, value: string | null, agentNames: Readonly<Record<string, string>>, catalogue: LeadCatalogue): string {
  if (value === null) return '-'
  switch (field) {
    case 'stage':
      return tDynamic(`stage.${value}`, value)
    // OPT-9: the GA's label for the code, even if the value was renamed or hidden since
    case 'interest':
      return catalogue.label('interest', value)
    case 'careStatus':
      return catalogue.label('care_status', value)
    case 'assignee':
      return agentNames[value] ? `${agentNames[value]} (${value})` : value
    case 'consent':
      return t(value === 'true' ? 'leads.consentYes' : 'leads.consentNo')
    case 'released':
      return tDynamic(`leads.releaseReason.${value}`, value)
    case 'dob':
      return showDate(value) ?? '-'
    case 'descriptionImages':
      return t('leads.descriptionImages.count', { count: value })
    case 'nextAction':
      return new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Ho_Chi_Minh', dateStyle: 'short', timeStyle: 'short' }).format(new Date(value))
    default:
      return value
  }
}
