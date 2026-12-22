import { useCallback, useSyncExternalStore } from 'react'

/**
 * Decided 22/12/2026 (owner): the AI assistant (AI-3) stays open as the chat windows do, across clicks
 * outside it, screens and reloads, until the person closes it. What is open is kept on this device for
 * each person: 'new' or the id of a conversation; '' is closed. The text itself is never kept here.
 */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
export const isConversationId = (value: string) => UUID.test(value)
/** Storage and links can be edited by hand: anything else means a new conversation. */
export const aiValue = (value: string | null) => (!value ? '' : isConversationId(value) ? value : 'new')

const listeners = new Set<() => void>()
const cache = new Map<string, string>()
const storageKey = (userId: string) => `aiDock:${userId}`

function read(userId: string): string {
  const cached = cache.get(userId)
  if (cached !== undefined) return cached
  let value = ''
  try {
    value = aiValue(localStorage.getItem(storageKey(userId)))
  } catch {
    value = ''
  }
  cache.set(userId, value)
  return value
}

function write(userId: string, value: string) {
  cache.set(userId, value)
  try {
    if (value) localStorage.setItem(storageKey(userId), value)
    else localStorage.removeItem(storageKey(userId))
  } catch {
    // A full or blocked storage only closes the assistant on reload
  }
  for (const listener of listeners) listener()
}

const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

/** What the signed-in person has open in the assistant, and a way to change it. */
export function useAiDock(userId: string): [string, (value: string) => void] {
  const value = useSyncExternalStore(subscribe, () => read(userId))
  const change = useCallback((next: string) => write(userId, next), [userId])
  return [value, change]
}

export const ASSISTANT_ID = 'ai-assistant'

/** With a mouse the question box takes the focus, so typing starts at once; on a touch screen the window does, or the keyboard would pop up. */
export function focusAssistant() {
  const panel = document.getElementById(ASSISTANT_ID)
  const field = window.matchMedia('(pointer: fine)').matches ? panel?.querySelector<HTMLTextAreaElement>('textarea:not(:disabled)') : null
  ;(field ?? panel)?.focus()
}
