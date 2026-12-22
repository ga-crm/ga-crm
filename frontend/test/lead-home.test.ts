import { describe, expect, it } from 'vitest'
import { fromList, leadHome } from '../src/lib/leadHome'

describe('the list a lead goes back to (decided 22/12/2026)', () => {
  it('is the list it was opened from, with its tab and filters but no open panel', () => {
    const pool = fromList({ pathname: '/leads/pool', search: '?tab=DROPPED&page=2&peek=abc' })
    expect(pool).toEqual({ from: '/leads/pool?tab=DROPPED&page=2' })
    // Still the pool once the lead has been given out, so the next one is a click away
    expect(leadHome(pool, '00100004', true)).toEqual({ to: '/leads/pool?tab=DROPPED&page=2', pool: true })
    const active = fromList({ pathname: '/leads', search: '?tab=overdue' })
    expect(leadHome(active, '00100004', true)).toEqual({ to: '/leads?tab=overdue', pool: false })
    expect(fromList({ pathname: '/leads/pool', search: '?peek=abc' })).toEqual({ from: '/leads/pool' })
  })

  it('opened another way, is the list that holds the lead', () => {
    expect(leadHome(null, null, true)).toEqual({ to: '/leads/pool', pool: true })
    expect(leadHome(null, '00100004', true)).toEqual({ to: '/leads', pool: false })
    // Not loaded yet
    expect(leadHome(null, undefined, true)).toEqual({ to: '/leads', pool: false })
  })

  it('never sends someone to the pool they cannot open, nor to another address', () => {
    expect(leadHome(null, null, false)).toEqual({ to: '/leads', pool: false })
    expect(leadHome({ from: '/leads/pool' }, null, false)).toEqual({ to: '/leads', pool: false })
    for (const from of ['https://example.com', '//example.com', '/users', 7])
      expect(leadHome({ from }, '00100004', true)).toEqual({ to: '/leads', pool: false })
  })
})
