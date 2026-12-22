import { describe, expect, it } from 'vitest'
import { closeWindow, dismissBubble, dockLayout, fitWindows, keepKnown, maxWindows, minimise, openWindow, withUnread } from '../src/lib/chatDock'
import type { DockState } from '../src/lib/chatDock'

const empty: DockState = { windows: [], bubbles: [], dismissed: {} }

/** Decided 18/12/2026 (owner): chat windows docked at the bottom and bubbles, as Facebook does it. */
describe('chat dock', () => {
  it('fits two windows from 1280 px, one below', () => {
    expect(maxWindows(1440)).toBe(2)
    expect(maxWindows(1280)).toBe(2)
    expect(maxWindows(1100)).toBe(1)
  })

  // Decided 22/12/2026 (owner): the AI assistant is docked too
  it('gives the AI assistant its place and moves the conversations to its left', () => {
    expect(dockLayout(1500, true, 2)).toEqual({ max: 2, shift: 432, aiCovered: false })
    expect(dockLayout(1280, true, 2)).toEqual({ max: 1, shift: 432, aiCovered: false })
    expect(dockLayout(1280, false, 2)).toEqual({ max: 2, shift: 0, aiCovered: false })
  })

  it('where one fits, a conversation covers the assistant and leaves it open', () => {
    expect(dockLayout(800, true, 0)).toEqual({ max: 1, shift: 0, aiCovered: false })
    expect(dockLayout(800, true, 1)).toEqual({ max: 1, shift: 0, aiCovered: true })
  })

  it('turns the oldest windows into bubbles when fewer fit, none lost', () => {
    const state: DockState = { windows: ['b', 'a'], bubbles: ['c'], dismissed: {} }
    expect(fitWindows(state, 1)).toMatchObject({ windows: ['b'], bubbles: ['a', 'c'] })
    expect(fitWindows(state, 0)).toMatchObject({ windows: [], bubbles: ['b', 'a', 'c'] })
    expect(fitWindows(state, 2)).toBe(state)
  })

  it('opens the newest window first; the oldest past the limit becomes a bubble', () => {
    let state = openWindow(empty, 'a', 2)
    state = openWindow(state, 'b', 2)
    expect(state.windows).toEqual(['b', 'a'])
    state = openWindow(state, 'c', 2)
    expect(state).toMatchObject({ windows: ['c', 'b'], bubbles: ['a'] })
  })

  it('opening a bubble moves it into a window', () => {
    const state = openWindow({ windows: ['b'], bubbles: ['a'], dismissed: {} }, 'a', 2)
    expect(state).toMatchObject({ windows: ['a', 'b'], bubbles: [] })
  })

  it('"—" turns a window into a bubble, "×" closes it with none left', () => {
    const open: DockState = { windows: ['a', 'b'], bubbles: [], dismissed: {} }
    expect(minimise(open, 'a')).toMatchObject({ windows: ['b'], bubbles: ['a'] })
    expect(closeWindow(open, 'a')).toMatchObject({ windows: ['b'], bubbles: [] })
  })

  it('a new message adds a bubble, never a window, and not twice', () => {
    const state = withUnread({ windows: ['a'], bubbles: ['b'], dismissed: {} }, [
      { id: 'a', updatedAt: '2026-12-18T10:00:00Z' },
      { id: 'b', updatedAt: '2026-12-18T10:00:00Z' },
      { id: 'c', updatedAt: '2026-12-18T10:00:00Z' },
    ])
    expect(state).toMatchObject({ windows: ['a'], bubbles: ['c', 'b'] })
  })

  it('a dismissed bubble comes back only with a newer message', () => {
    const gone = dismissBubble({ windows: [], bubbles: ['a'], dismissed: {} }, 'a', '2026-12-18T10:00:00Z')
    expect(gone.bubbles).toEqual([])
    expect(withUnread(gone, [{ id: 'a', updatedAt: '2026-12-18T10:00:00Z' }])).toBe(gone)
    expect(withUnread(gone, [{ id: 'a', updatedAt: '2026-12-18T10:05:00Z' }]).bubbles).toEqual(['a'])
  })

  it('drops conversations the person left', () => {
    const state = keepKnown({ windows: ['a', 'x'], bubbles: ['y', 'b'], dismissed: {} }, new Set(['a', 'b']))
    expect(state).toMatchObject({ windows: ['a'], bubbles: ['b'] })
  })
})
