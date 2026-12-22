import { useCallback, useSyncExternalStore } from 'react'

/**
 * Decided 18/12/2026 (owner): chat as Facebook does it. Each open conversation is a window docked at
 * the bottom of the screen; a minimised one becomes a round bubble above the chat button. What is
 * open is kept on this device for each person, so it stays across screens and reloads.
 */
export interface DockState {
  /** Docked windows, newest first. */
  windows: string[]
  /** Bubbles, newest first. */
  bubbles: string[]
  /** Conversations whose bubble was dismissed, with the time of their last message then. */
  dismissed: Record<string, string>
}

const EMPTY: DockState = { windows: [], bubbles: [], dismissed: {} }
/** At most this many bubbles; the rest are counted on a "+n" bubble. */
export const MAX_BUBBLES = 4

/** How many windows fit beside each other: two on wide screens, one below 1280 px (decided 18/12/2026). */
export const maxWindows = (width: number): number => (width >= 1280 ? 2 : 1)

/** The AI assistant's window and the gap between docked windows, in px. */
export const AI_WIDTH = 420
export const DOCK_GAP = 12

/** How many conversations fit to the left of the AI assistant while it is open; 0: it needs the place itself. */
export const windowsBesideAi = (width: number): number => (width >= 1440 ? 2 : width >= 900 ? 1 : 0)

/**
 * Decided 22/12/2026 (owner): the assistant is docked like the conversations, next to the utility
 * button, and they move to its left. Where only one of them fits, a conversation opened later covers
 * the assistant, which is there again once that conversation is closed or minimised.
 */
export function dockLayout(width: number, aiOpen: boolean, windows: number): { max: number; shift: number; aiCovered: boolean } {
  if (!aiOpen) return { max: maxWindows(width), shift: 0, aiCovered: false }
  const beside = windowsBesideAi(width)
  return beside > 0 ? { max: beside, shift: AI_WIDTH + DOCK_GAP, aiCovered: false } : { max: 1, shift: 0, aiCovered: windows > 0 }
}

const without = (list: string[], id: string) => list.filter((item) => item !== id)

/** Opens a conversation in a window; the oldest window past `max` becomes a bubble. */
export function openWindow(state: DockState, id: string, max: number): DockState {
  const windows = [id, ...without(state.windows, id)]
  const overflow = windows.slice(max)
  return {
    windows: windows.slice(0, max),
    bubbles: [...overflow, ...without(state.bubbles, id).filter((item) => !overflow.includes(item))],
    dismissed: state.dismissed,
  }
}

/** Fewer windows fit than are open: the oldest become bubbles. */
export function fitWindows(state: DockState, max: number): DockState {
  if (state.windows.length <= max) return state
  const overflow = state.windows.slice(max)
  return { ...state, windows: state.windows.slice(0, max), bubbles: [...overflow, ...state.bubbles.filter((id) => !overflow.includes(id))] }
}

/** "—": the window becomes a bubble. */
export const minimise = (state: DockState, id: string): DockState => ({
  windows: without(state.windows, id),
  bubbles: [id, ...without(state.bubbles, id)],
  dismissed: state.dismissed,
})

/** "×" on a window: it closes, with no bubble left behind. */
export const closeWindow = (state: DockState, id: string): DockState => ({ ...state, windows: without(state.windows, id) })

/** "×" on a bubble: it goes until a newer message arrives (`lastAt`). */
export const dismissBubble = (state: DockState, id: string, lastAt: string): DockState => ({
  ...state,
  bubbles: without(state.bubbles, id),
  dismissed: { ...state.dismissed, [id]: lastAt },
})

/**
 * A new message: an unread conversation that is neither open nor dismissed since gets a bubble. It
 * never opens a window by itself, so it does not cover the work on screen (decided 18/12/2026).
 */
export function withUnread(state: DockState, unread: { id: string; updatedAt: string }[]): DockState {
  const fresh = unread.filter(
    (item) => !state.windows.includes(item.id) && !state.bubbles.includes(item.id) && !(state.dismissed[item.id] && state.dismissed[item.id] >= item.updatedAt),
  )
  if (fresh.length === 0) return state
  return { ...state, bubbles: [...fresh.map((item) => item.id), ...state.bubbles] }
}

/** Drops conversations the person no longer belongs to. */
export function keepKnown(state: DockState, known: Set<string>): DockState {
  const windows = state.windows.filter((id) => known.has(id))
  const bubbles = state.bubbles.filter((id) => known.has(id))
  if (windows.length === state.windows.length && bubbles.length === state.bubbles.length) return state
  return { ...state, windows, bubbles }
}

// The store: one per person, in localStorage, shared by every component that reads it
const listeners = new Set<() => void>()
const cache = new Map<string, DockState>()
const storageKey = (userId: string) => `chatDock:${userId}`

function read(userId: string): DockState {
  const cached = cache.get(userId)
  if (cached) return cached
  let state = EMPTY
  try {
    const parsed = JSON.parse(localStorage.getItem(storageKey(userId)) ?? 'null') as Partial<DockState> | null
    const ids = (value: unknown) => (Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : [])
    if (parsed) state = { windows: ids(parsed.windows), bubbles: ids(parsed.bubbles), dismissed: typeof parsed.dismissed === 'object' && parsed.dismissed ? parsed.dismissed : {} }
  } catch {
    state = EMPTY
  }
  cache.set(userId, state)
  return state
}

function write(userId: string, next: DockState) {
  if (next === read(userId)) return
  cache.set(userId, next)
  try {
    localStorage.setItem(storageKey(userId), JSON.stringify(next))
  } catch {
    // A full or blocked storage only loses the dock on reload
  }
  for (const listener of listeners) listener()
}

const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

/** The dock of the signed-in person and a way to change it. */
export function useChatDock(userId: string): [DockState, (change: (state: DockState) => DockState) => void] {
  const state = useSyncExternalStore(subscribe, () => read(userId))
  const change = useCallback((next: (state: DockState) => DockState) => write(userId, next(read(userId))), [userId])
  return [state, change]
}
