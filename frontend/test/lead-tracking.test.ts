import { describe, expect, it } from 'vitest'
import { cellLeadsQuery, dialogKeys, groupKeys, leavesClientsOut, trackingValue } from '../src/lib/leadTracking'
import type { LeadTracking, LeadTrackingRow } from '../src/lib/types'

const row = { total: 16, contacted: 11, interests: { LIFE: 4 }, careStatuses: { WON: 1 }, sources: { Facebook: 7 }, results: { NO_ANSWER: 2 } } as unknown as LeadTrackingRow

describe('the dialog of "Báo cáo lead" (decided 30/12/2026)', () => {
  it('reads the count a list is compared with', () => {
    expect(['', 'total', 'contacted', 'interest:LIFE', 'care:WON', 'source:Facebook'].map((key) => trackingValue(row, key))).toEqual([16, 16, 11, 4, 1, 7])
  })

  it('counts the leads nothing is written for and those of a hidden value, so a group adds up to the total', () => {
    const columns = { interests: [{ code: 'LIFE', label: '' }], careStatuses: [{ code: 'WON', label: '' }, { code: 'LOW_POTENTIAL', label: '' }], sources: [] } as LeadTracking['columns']
    const held = { ...row, careStatuses: { WON: 1, CARING: 2 } }
    const keys = groupKeys(held, columns, 'care')
    expect(keys).toEqual(['care:WON', 'care:LOW_POTENTIAL', 'care:CARING', 'care:NONE'])
    expect(keys.map((key) => trackingValue(held, key))).toEqual([1, 0, 2, 13])
    expect(trackingValue(row, 'interest:NONE')).toBe(12)
    expect(dialogKeys(held, columns)).toEqual(expect.arrayContaining(['contacted', 'care:CARING', 'care:NONE', 'interest:NONE']))
    expect(cellLeadsQuery('00100004', 'care:NONE', { from: '', to: '' })).toEqual({ assignee: '00100004', care: 'NONE' })
  })

  it('counts by the latest care result, the four of the care form and the leads with none', () => {
    const keys = groupKeys(row, { interests: [], careStatuses: [], sources: [] }, 'result')
    expect(keys).toEqual(['result:NO_ANSWER', 'result:TALKED', 'result:APPOINTMENT', 'result:REFUSED', 'result:NONE'])
    expect(keys.map((key) => trackingValue(row, key))).toEqual([2, 0, 0, 0, 14])
    expect(cellLeadsQuery('ALL', 'result:NO_ANSWER', { from: '', to: '' })).toEqual({ careResult: 'NO_ANSWER' })
  })

  it('leaves customers on the client side out of every list but "Đã chốt"', () => {
    expect(leavesClientsOut('')).toBe(true)
    expect(leavesClientsOut('interest:LIFE', 'HIGH_POTENTIAL')).toBe(true)
    expect(leavesClientsOut('care:WON')).toBe(false)
    expect(leavesClientsOut('', 'WON')).toBe(false)
  })
})
