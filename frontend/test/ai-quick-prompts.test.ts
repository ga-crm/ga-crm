import { describe, expect, it } from 'vitest'
import { quickPrompts } from '../src/lib/aiQuickPrompts'
import vi from '../src/i18n/vi.json'

describe('AI-1: quick questions by screen and role', () => {
  it('follows the role on the general screen and the screen elsewhere', () => {
    expect(quickPrompts('GENERAL', ['FC']).map((item) => item.key)).toEqual(['myDay', 'closeChance', 'careMore', 'careOpportunity', 'overdueLeads', 'careWeek'])
    expect(quickPrompts('GENERAL', ['UM', 'FC'])[0].key).toBe('lineOverdue')
    expect(quickPrompts('GENERAL', ['GAD'])[0]).toEqual({ key: 'gaWeek', task: 'ANALYSIS' })
    // Decided 04/12/2026: Admin runs the GA with the director, so it gets the director's questions
    expect(quickPrompts('GENERAL', ['ADMIN'])).toEqual(quickPrompts('GENERAL', ['GAD']))
    expect(quickPrompts('LEAD', ['FC']).map((item) => item.task)).toEqual(['LOOKUP', 'ANALYSIS', 'PLANNING', 'CREATIVE'])
  })

  it('leads with sales questions: closing chances and clients who need more care (01/12/2026)', () => {
    expect(quickPrompts('GENERAL', ['FC']).map((item) => item.key)).toEqual(expect.arrayContaining(['closeChance', 'careMore', 'careOpportunity']))
    expect(quickPrompts('GENERAL', ['BM']).map((item) => item.key)).toEqual(expect.arrayContaining(['lineCloseChance', 'lineSupport']))
    expect(quickPrompts('GENERAL', ['GAD']).map((item) => item.key)).toEqual(expect.arrayContaining(['gaCloseChance', 'careMore']))
    expect(quickPrompts('CLIENT_LIST', ['FC']).map((item) => item.key)).toEqual(expect.arrayContaining(['careMore', 'careOpportunity', 'upsell']))
    // Decided 04/12/2026: Admin's assistant reads the CRM too, so it gets the sales questions
    expect(quickPrompts('GENERAL', ['ADMIN']).map((item) => item.key)).toEqual(expect.arrayContaining(['gaCloseChance', 'careMore']))
  })

  it('offers at most 8 questions, none twice (AI-1)', () => {
    for (const context of ['GENERAL', 'LEAD', 'CLIENT', 'LEAD_LIST', 'CLIENT_LIST'] as const)
      for (const roles of [['FC'], ['BM'], ['GAD'], ['ADMIN']]) {
        const keys = quickPrompts(context, roles).map((item) => item.key)
        expect(keys.length).toBeLessThanOrEqual(8)
        expect(new Set(keys).size).toBe(keys.length)
      }
  })

  it('has every question in the catalogue, within 60 characters', () => {
    const catalogue = vi as Record<string, string>
    for (const context of ['GENERAL', 'LEAD', 'CLIENT', 'LEAD_LIST', 'CLIENT_LIST'] as const)
      for (const roles of [['FC'], ['BM'], ['GAD'], ['ADMIN']])
        for (const item of quickPrompts(context, roles)) {
          const text = catalogue[`assistant.quick.${item.key}`]
          expect(text, item.key).toBeTruthy()
          expect(text.length).toBeLessThanOrEqual(60)
        }
  })
})
