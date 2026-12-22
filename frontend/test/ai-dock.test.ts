import { describe, expect, it } from 'vitest'
import { aiValue } from '../src/lib/aiDock'

/** Decided 22/12/2026 (owner): the assistant stays open until it is closed (AI-3). */
describe('ai dock', () => {
  it('keeps a conversation id, and reads anything else as a new conversation', () => {
    const id = '01a2272e-044a-78d1-bc4c-5f4b203e321c'
    expect([aiValue(id), aiValue('new'), aiValue('<script>'), aiValue(''), aiValue(null)]).toEqual([id, 'new', 'new', '', ''])
  })
})
