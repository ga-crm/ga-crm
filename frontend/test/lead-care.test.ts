import { describe, expect, it } from 'vitest'
import { careEffectOf, isUnlogged } from '../src/lib/care'

// Decided 20/12/2026 (owner, way B): the care form says what a result changes by itself, as the API does
describe('careEffectOf (rule 11)', () => {
  it('no answer marks the interest only when none is set', () => {
    expect(careEffectOf('NO_ANSWER', { interest: null, stage: 'NEW' })).toEqual({ interest: 'NOT_REACHED' })
    expect(careEffectOf('NO_ANSWER', { interest: 'LIFE', stage: 'CONTACTED' })).toEqual({})
  })

  it('an appointment moves the lead forward, never back', () => {
    expect(careEffectOf('APPOINTMENT', { interest: 'LIFE', stage: 'CONTACTED' })).toEqual({ stage: 'APPOINTMENT' })
    expect(careEffectOf('APPOINTMENT', { interest: 'LIFE', stage: 'PROPOSAL' })).toEqual({})
  })

  it('a refusal marks the customer not interested; talking changes nothing', () => {
    expect(careEffectOf('REFUSED', { interest: 'LIFE', stage: 'MET' })).toEqual({ interest: 'NOT_INTERESTED' })
    expect(careEffectOf('REFUSED', { interest: 'NOT_INTERESTED', stage: 'MET' })).toEqual({})
    expect(careEffectOf('TALKED', { interest: null, stage: 'NEW' })).toEqual({})
    expect(careEffectOf('', { interest: null, stage: 'NEW' })).toEqual({})
  })
})

// Decided 20/12/2026 (owner): past "Mới" a lead must have a contact logged
describe('isUnlogged', () => {
  it('flags a held lead past Mới with no contact logged', () => {
    expect(isUnlogged({ stage: 'CONTACTED', lastContactAt: null, assignedAgentCode: '00100005' })).toBe(true)
    expect(isUnlogged({ stage: 'NEW', lastContactAt: null, assignedAgentCode: '00100005' })).toBe(false)
    expect(isUnlogged({ stage: 'LOST', lastContactAt: null, assignedAgentCode: '00100005' })).toBe(false)
    expect(isUnlogged({ stage: 'MET', lastContactAt: '2026-12-20T03:00:00Z', assignedAgentCode: '00100005' })).toBe(false)
    expect(isUnlogged({ stage: 'MET', lastContactAt: null, assignedAgentCode: null })).toBe(false)
  })
})
