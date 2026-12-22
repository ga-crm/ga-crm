import { describe, expect, it } from 'vitest'
import { neighbours } from '../src/lib/neighbours'

describe('stepping from one lead to the next in the quick view', () => {
  it('gives the records on both sides and the place in the list', () => {
    expect(neighbours(['a', 'b', 'c'], 'b')).toEqual({ previous: 'a', next: 'c', position: 2 })
  })
  it('stops at both ends', () => {
    expect(neighbours(['a', 'b'], 'a')).toEqual({ previous: null, next: 'b', position: 1 })
    expect(neighbours(['a', 'b'], 'b')).toEqual({ previous: 'a', next: null, position: 2 })
  })
  it('offers nothing for a record the list does not hold', () => {
    expect(neighbours(['a'], 'x')).toEqual({ previous: null, next: null, position: 0 })
  })
})
