import { describe, expect, it } from 'vitest'
import { readHubRequest } from '../src/lib/hubConnect'

const challenge = 'a'.repeat(43)
const read = (query: Record<string, string>) => readHubRequest(new URLSearchParams(query))

describe('signing in to the marketing hub (decided 22/12/2026)', () => {
  it('takes the state and the challenge the hub sent', () => {
    expect(read({ state: 'abcdefgh', code_challenge: challenge })).toEqual({ state: 'abcdefgh', codeChallenge: challenge })
  })
  it.each([
    ['nothing', {}],
    ['a short state', { state: 'abc', code_challenge: challenge }],
    ['a long state', { state: 'a'.repeat(513), code_challenge: challenge }],
    ['no challenge', { state: 'abcdefgh' }],
    ['a challenge that is no SHA-256', { state: 'abcdefgh', code_challenge: `${challenge}=` }],
  ])('drops %s', (_name, query) => {
    expect(read(query as Record<string, string>)).toBeNull()
  })
})
