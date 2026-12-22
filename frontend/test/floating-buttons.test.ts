import { describe, expect, it } from 'vitest'
import { bubbleBottom, fanOffsets, TOOL_SIZE } from '../src/lib/floatingButtons'

describe('the utility button (decided 22/12/2026)', () => {
  it.each([2, 3, 4])('fans %i tools from straight up to straight left without touching', (count) => {
    const spots = fanOffsets(count)
    expect(spots[0].left).toBe(0)
    expect(spots[count - 1].up).toBe(0)
    for (let index = 1; index < count; index += 1)
      expect(Math.hypot(spots[index].left - spots[index - 1].left, spots[index].up - spots[index - 1].up)).toBeGreaterThanOrEqual(TOOL_SIZE + 10)
  })
  it('puts a single tool up and to the left', () => {
    const [spot] = fanOffsets(1)
    expect(spot.left).toBe(spot.up)
  })
  it('stacks the chat bubbles above the button, 12 px apart', () => {
    expect([bubbleBottom(0), bubbleBottom(1)]).toEqual([148, 208])
  })
})
