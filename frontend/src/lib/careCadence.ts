/**
 * Decided 22/12/2026 (owner): a care result's cadence ("cập nhật tối thiểu N ngày 1 lần") is kept in
 * days and entered as a number of days, weeks or months (a month is 30 days).
 */
export const CADENCE_UNITS = ['DAY', 'WEEK', 'MONTH'] as const
export type CadenceUnit = (typeof CADENCE_UNITS)[number]
export const UNIT_DAYS: Record<CadenceUnit, number> = { DAY: 1, WEEK: 7, MONTH: 30 }
/** The API's bounds, in days. */
export const CADENCE_MAX_DAYS = 365

/** Days as the largest unit that divides them: 30 days is a month, 14 days two weeks. */
export function cadenceOf(days: number | null): { amount: string; unit: CadenceUnit } {
  if (!days) return { amount: '', unit: 'DAY' }
  if (days % UNIT_DAYS.MONTH === 0) return { amount: String(days / UNIT_DAYS.MONTH), unit: 'MONTH' }
  if (days % UNIT_DAYS.WEEK === 0) return { amount: String(days / UNIT_DAYS.WEEK), unit: 'WEEK' }
  return { amount: String(days), unit: 'DAY' }
}

/** The days a typed amount means: null when empty (no reminder), undefined when it is not valid. */
export function cadenceDays(amount: string, unit: CadenceUnit): number | null | undefined {
  const text = amount.trim()
  if (!text) return null
  if (!/^\d{1,3}$/.test(text)) return undefined
  const days = Number(text) * UNIT_DAYS[unit]
  return days >= 1 && days <= CADENCE_MAX_DAYS ? days : undefined
}

