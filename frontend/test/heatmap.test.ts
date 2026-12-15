import { describe, expect, it } from 'vitest'
import { daysBetween, heatLevel } from '../src/lib/heatmap'

describe('activity heatmap (decided 15/12/2026)', () => {
  it('lists every day of the period, both ends, across a month end', () => {
    expect(daysBetween('2026-11-29', '2026-12-02')).toEqual(['2026-11-29', '2026-11-30', '2026-12-01', '2026-12-02'])
    expect(daysBetween('2026-12-02', '2026-12-01')).toEqual([])
    expect(daysBetween('2026-01-01', '2028-01-01')).toHaveLength(400)
  })

  it('an empty cell for nothing, then four steps up to the busiest cell', () => {
    expect(heatLevel(0, 8)).toBe(0)
    expect(heatLevel(1, 8)).toBe(1)
    expect(heatLevel(2, 8)).toBe(1)
    expect(heatLevel(3, 8)).toBe(2)
    expect(heatLevel(8, 8)).toBe(4)
    expect(heatLevel(3, 0)).toBe(0)
  })
})
