import { describe, expect, it } from 'vitest'
import { parseEvent, withNames } from '../src/lib/aiStream'

describe('AI-8: the answer stream', () => {
  it('reads one server-sent event', () => {
    expect(parseEvent('event: delta\ndata: {"text":"Xin chào"}')).toEqual({ event: 'delta', data: { text: 'Xin chào' } })
    expect(parseEvent('event: error\ndata: {"error":"ai_key_invalid"}')).toEqual({ event: 'error', data: { error: 'ai_key_invalid' } })
  })

  it('skips blocks that are not events', () => {
    expect(parseEvent(': keep-alive')).toBeNull()
    expect(parseEvent('event: delta')).toBeNull()
    expect(parseEvent('event: delta\ndata: {broken')).toBeNull()
  })
})

describe('AI-20: tokens shown as names', () => {
  const names = { L1: 'Nguyễn Văn An', K1: 'Trần Thị Bình', K2: 'Lê Hoa' }

  it('replaces single and grouped tokens', () => {
    expect(withNames('Gọi [L1] trước, rồi [K1, K2].', names)).toBe('Gọi Nguyễn Văn An trước, rồi Trần Thị Bình, Lê Hoa.')
  })

  it('leaves unknown tokens and other brackets alone', () => {
    expect(withNames('[L9] và [S1] và [sđt]', names)).toBe('[L9] và [S1] và [sđt]')
  })
})
