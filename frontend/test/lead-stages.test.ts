import { describe, expect, it } from 'vitest'
import { APPLICATION_NO, POLICY_NO, canMove, stageAfterChoice } from '../src/lib/leadStages'

describe('LEAD-19 moves', () => {
  it('never moves back to NEW; ISSUED is for lead managers', () => {
    expect(canMove('CONTACTED', 'APPOINTMENT', false)).toBe(true)
    expect(canMove('CONTACTED', 'NEW', true)).toBe(false)
    expect(canMove('PROPOSAL', 'ISSUED', false)).toBe(false)
    expect(canMove('ISSUED', 'LOST', false)).toBe(false)
    expect(canMove('PROPOSAL', 'ISSUED', true)).toBe(true)
    expect(canMove('MET', 'MET', true)).toBe(false)
  })

  it('checks the numbers SUBMITTED needs (LEAD-11)', () => {
    expect(APPLICATION_NO.test('HS12345')).toBe(true)
    expect(APPLICATION_NO.test('HS-1')).toBe(false)
    expect(POLICY_NO.test('012345678')).toBe(true)
    expect(POLICY_NO.test('12345678')).toBe(false)
  })
})

/** Decided 21/12/2026 (owner): "Cập nhật lead" shows the stage the choices give, as the API sets it. */
describe('stageAfterChoice', () => {
  const lead = { stage: 'PROPOSAL' as const, interest: 'LIFE', careStatus: 'HIGH_POTENTIAL', lastContactAt: '2026-12-20T10:00:00Z' }
  it('keeps the stage while nothing that moves it changes', () => {
    expect(stageAfterChoice(lead, { interest: 'LIFE', careStatus: 'HIGH_POTENTIAL' })).toBe('PROPOSAL')
    // A care value the GA added is only a label
    expect(stageAfterChoice(lead, { interest: 'LIFE', careStatus: 'GA_LABEL' })).toBe('PROPOSAL')
  })
  it('won is submitted, dropped or not interested is lost', () => {
    expect(stageAfterChoice(lead, { interest: 'LIFE', careStatus: 'WON' })).toBe('SUBMITTED')
    expect(stageAfterChoice({ ...lead, stage: 'ISSUED' }, { interest: 'LIFE', careStatus: 'WON' })).toBe('ISSUED')
    expect(stageAfterChoice(lead, { interest: 'LIFE', careStatus: 'DROPPED' })).toBe('LOST')
    expect(stageAfterChoice(lead, { interest: 'LIFE', careStatus: 'NOT_INTERESTED' })).toBe('LOST')
  })
  it('a new lead is contacted only once a contact is logged; a won one moves on', () => {
    const fresh = { stage: 'NEW' as const, interest: null, careStatus: null, lastContactAt: null }
    expect(stageAfterChoice(fresh, { interest: 'LIFE', careStatus: '' })).toBe('NEW')
    expect(stageAfterChoice({ ...fresh, lastContactAt: '2026-12-20T10:00:00Z' }, { interest: 'LIFE', careStatus: '' })).toBe('CONTACTED')
    expect(stageAfterChoice(fresh, { interest: '', careStatus: 'WON' })).toBe('SUBMITTED')
  })
})
