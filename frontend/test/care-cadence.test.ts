import { describe, expect, it } from 'vitest'
import { cadenceDays, cadenceOf } from '../src/lib/careCadence'

describe('care cadence (decided 22/12/2026)', () => {
  it('shows days in the largest unit that divides them', () => {
    expect(cadenceOf(null)).toEqual({ amount: '', unit: 'DAY' })
    expect(cadenceOf(2)).toEqual({ amount: '2', unit: 'DAY' })
    expect(cadenceOf(14)).toEqual({ amount: '2', unit: 'WEEK' })
    expect(cadenceOf(30)).toEqual({ amount: '1', unit: 'MONTH' })
  })
  it('reads a typed amount as days within 1 to 365, empty for none', () => {
    expect(cadenceDays('', 'DAY')).toBeNull()
    expect(cadenceDays('3', 'DAY')).toBe(3)
    expect(cadenceDays('2', 'WEEK')).toBe(14)
    expect(cadenceDays('12', 'MONTH')).toBe(360)
    for (const [amount, unit] of [['0', 'DAY'], ['13', 'MONTH'], ['1.5', 'DAY'], ['-2', 'DAY'], ['abc', 'WEEK']] as const)
      expect(cadenceDays(amount, unit)).toBeUndefined()
  })
})
