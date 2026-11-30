import { describe, expect, it } from 'vitest'
import { quickPrompts } from '../src/lib/aiQuickPrompts'
import vi from '../src/i18n/vi.json'

describe('AI-1: quick questions by screen and role', () => {
  it('follows the role on the general screen and the screen elsewhere', () => {
    expect(quickPrompts('GENERAL', ['FC']).map((item) => item.key)).toEqual(['myDay', 'overdueLeads', 'careWeek'])
    expect(quickPrompts('GENERAL', ['UM', 'FC'])[0].key).toBe('lineOverdue')
    expect(quickPrompts('GENERAL', ['GAD'])[0]).toEqual({ key: 'gaWeek', task: 'ANALYSIS' })
    expect(quickPrompts('GENERAL', ['ADMIN']).map((item) => item.key)).toEqual(['howImport', 'howInvite'])
    expect(quickPrompts('LEAD', ['FC']).map((item) => item.task)).toEqual(['LOOKUP', 'PLANNING', 'CREATIVE'])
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
