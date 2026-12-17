import { describe, expect, it } from 'vitest'
import { titleWithCount } from '../src/lib/unreadBadge'

/** Decided 18/12/2026 (owner): unread chat messages in the tab's title. */
describe('unread badge', () => {
  it('puts the count in front of the title, once, and takes it away at zero', () => {
    expect(titleWithCount('GA CRM', 3)).toBe('(3) GA CRM')
    expect(titleWithCount('(3) GA CRM', 5)).toBe('(5) GA CRM')
    expect(titleWithCount('(5) GA CRM', 0)).toBe('GA CRM')
    expect(titleWithCount('GA CRM', 120)).toBe('(99+) GA CRM')
    expect(titleWithCount('(99+) GA CRM', 2)).toBe('(2) GA CRM')
  })
})
