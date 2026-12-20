import { describe, expect, it } from 'vitest'
import { dateRangeProblem, isCalendarDate, pastRange, readDateRange, readPeriod, untilToday } from '../src/lib/dateRange'

const TODAY = '2026-12-15'

describe('date range filters (decided 15/12/2026)', () => {
  it('DATA-2: only real days written YYYY-MM-DD', () => {
    for (const value of ['2026-02-30', '2026-13-01', '15/12/2026', '2026-1-5', '1899-12-31', '', 'abc']) expect(isCalendarDate(value)).toBe(false)
    expect(isCalendarDate('2024-02-29')).toBe(true)
  })

  it('refuses a day after today and an end before the start, naming the end just set', () => {
    expect(dateRangeProblem({ from: '2026-12-01', to: TODAY }, TODAY)).toBeNull()
    expect(dateRangeProblem({ from: '', to: '' }, TODAY)).toBeNull()
    expect(dateRangeProblem({ from: '', to: '2026-12-16' }, TODAY)).toBe('future')
    expect(dateRangeProblem({ from: '2026-02-30', to: '' }, TODAY, 'from')).toBe('notADate')
    expect(dateRangeProblem({ from: '2026-12-10', to: '2026-12-09' }, TODAY, 'to')).toBe('beforeStart')
    expect(dateRangeProblem({ from: '2026-12-10', to: '2026-12-09' }, TODAY, 'from')).toBe('afterEnd')
  })

  it('a hand-edited URL never yields a range the API refuses', () => {
    expect(readDateRange({ from: '2026-12-01', to: '2026-12-10' }, TODAY)).toEqual({ from: '2026-12-01', to: '2026-12-10' })
    expect(readDateRange({ from: 'x', to: '2026-12-31' }, TODAY)).toEqual({ from: '', to: '' })
    expect(readDateRange({ from: '2026-12-01', to: '2026-12-31' }, TODAY)).toEqual({ from: '2026-12-01', to: '' })
    expect(readDateRange({ from: '2026-12-10', to: '2026-12-01' }, TODAY)).toEqual({ from: '', to: '' })
  })

  it('quick picks end today at the latest; the week starts on Monday', () => {
    expect(pastRange('today', TODAY)).toEqual({ from: TODAY, to: TODAY })
    expect(pastRange('thisWeek', TODAY)).toEqual({ from: '2026-12-14', to: TODAY })
    expect(pastRange('thisMonth', TODAY)).toEqual({ from: '2026-12-01', to: TODAY })
    expect(pastRange('lastMonth', TODAY)).toEqual({ from: '2026-11-01', to: '2026-11-30' })
    // Decided 20/12/2026 (owner): "Hôm qua", across a month's start too, and "Tới nay"
    expect(pastRange('yesterday', TODAY)).toEqual({ from: '2026-12-14', to: '2026-12-14' })
    expect(pastRange('yesterday', '2026-12-01')).toEqual({ from: '2026-11-30', to: '2026-11-30' })
    expect(pastRange('toDate', TODAY)).toEqual({ from: '', to: TODAY })
  })
})

describe('report periods and links (decided 15/12/2026)', () => {
  const month = { from: '2026-12-01', to: '2026-12-31' }
  it('a period may end after today, but must be real, in order and at most 400 days', () => {
    expect(readPeriod({ from: '2026-12-01', to: '2026-12-31' }, month)).toEqual(month)
    expect(readPeriod({ from: '', to: '' }, month)).toEqual(month)
    expect(readPeriod({ from: '2026-11-01', to: '' }, month)).toEqual({ from: '2026-11-01', to: '2026-12-31' })
    expect(readPeriod({ from: '2026-12-10', to: '2026-12-01' }, month)).toEqual(month)
    expect(readPeriod({ from: '2026-02-30', to: '2026-03-01' }, month)).toEqual(month)
    expect(readPeriod({ from: '2025-01-01', to: '2026-12-31' }, month)).toEqual(month)
    // 400 days with both ends is the most, as the API's MAX_DAYS
    expect(dateRangeProblem({ from: '2026-01-01', to: '2027-02-05' }, '', 'to', 400)).toBe('tooLong')
    expect(dateRangeProblem({ from: '2026-01-01', to: '2027-02-04' }, '', 'to', 400)).toBeNull()
    expect(dateRangeProblem({ from: '2026-01-01', to: '2027-02-05' }, '')).toBeNull()
  })

  it('a link to the lead list stops at today', () => {
    expect(untilToday(month, TODAY)).toEqual({ from: '2026-12-01', to: TODAY })
    expect(untilToday({ from: '2027-01-01', to: '2027-01-31' }, TODAY)).toEqual({ from: TODAY, to: TODAY })
  })
})
