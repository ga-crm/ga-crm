import { presetRange } from './reportPeriods'

/** DATA-2: the earliest day a date filter accepts, as the API (`common/validators.ts`). */
const EARLIEST = '1900-01-01'

/** DATA-2: a day that exists on the calendar, written `YYYY-MM-DD`, as the API checks it. */
export function isCalendarDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || value < EARLIEST) return false
  const date = new Date(`${value}T00:00:00Z`)
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value)
}

/** Why a date of a range is refused, each with its message (`filter.date.*` in vi.json). */
export type DateRangeProblem = 'notADate' | 'future' | 'beforeStart' | 'afterEnd' | 'tooLong'

/** RPT-4: the longest report period, in days with both ends, as the API's `MAX_DAYS`. */
export const REPORT_MAX_DAYS = 400

/** Days from `from` to `to`, both included. */
const daysIn = (from: string, to: string) => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000) + 1

/**
 * Decided 15/12/2026 (owner): a date range filter over what already happened. Each end is a real day
 * not later than `max` (today), and the end is not before the start; either may be left open.
 * Returns the problem with `next`, or null when the range may be used; `changed` names the end just
 * set, so a wrong pair is reported on that end. `max` empty: no latest day (a report period may end
 * after today, RPT-4); `maxDays`: the longest range allowed.
 */
export function dateRangeProblem(next: { from: string; to: string }, max: string, changed: 'from' | 'to' = 'to', maxDays?: number): DateRangeProblem | null {
  for (const value of [next.from, next.to]) {
    if (!value) continue
    if (!isCalendarDate(value)) return 'notADate'
    if (max && value > max) return 'future'
  }
  if (next.from && next.to && next.to < next.from) return changed === 'from' ? 'afterEnd' : 'beforeStart'
  if (maxDays && next.from && next.to && daysIn(next.from, next.to) > maxDays) return 'tooLong'
  return null
}

/**
 * RPT-4 + decided 15/12/2026 (CLAUDE.md rule 11): a report period read from the URL. Both ends must
 * be real days, the end not before the start and the period at most `REPORT_MAX_DAYS`; a missing end
 * takes the fallback's, and a period that breaks a rule is replaced by the fallback whole.
 */
export function readPeriod(raw: { from: string; to: string }, fallback: { from: string; to: string }): { from: string; to: string } {
  const next = { from: raw.from || fallback.from, to: raw.to || fallback.to }
  return dateRangeProblem(next, '', 'to', REPORT_MAX_DAYS) ? fallback : next
}

/** A range cut at `today`, for a link to a list that only takes past days (the lead list). */
export const untilToday = (range: { from: string; to: string }, today: string) => ({
  from: range.from > today ? today : range.from,
  to: range.to > today ? today : range.to,
})

/**
 * Decided 15/12/2026 (owner): the range read from the URL, where anyone can edit it. A value that is
 * not a real day or is later than `max` is dropped; a pair whose end is before its start is dropped
 * whole. What comes out is always a range the API accepts.
 */
export function readDateRange(raw: { from: string; to: string }, max: string): { from: string; to: string } {
  const ok = (value: string) => (isCalendarDate(value) && value <= max ? value : '')
  const from = ok(raw.from)
  const to = ok(raw.to)
  return from && to && to < from ? { from: '', to: '' } : { from, to }
}

/**
 * The quick picks of a filter over the past: each ends today at the latest. Decided 20/12/2026
 * (owner): "Hôm qua" and "Tới nay" (every day up to today, the start left open) join them.
 */
export const PAST_PRESETS = ['yesterday', 'today', 'thisWeek', 'thisMonth', 'lastMonth', 'toDate'] as const
export type PastPreset = (typeof PAST_PRESETS)[number]

/** The day before a `YYYY-MM-DD` day. */
const dayBefore = (day: string) => new Date(Date.parse(`${day}T00:00:00Z`) - 86_400_000).toISOString().slice(0, 10)

/** A quick pick as Vietnam dates, both ends included, cut at `today`. */
export function pastRange(preset: PastPreset, today: string): { from: string; to: string } {
  if (preset === 'today') return { from: today, to: today }
  if (preset === 'yesterday') return { from: dayBefore(today), to: dayBefore(today) }
  if (preset === 'toDate') return { from: '', to: today }
  const range = presetRange(preset, today)
  return { from: range.from, to: range.to < today ? range.to : today }
}
