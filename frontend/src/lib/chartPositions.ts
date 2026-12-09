import { useSyncExternalStore } from 'react'

/**
 * Decided 09/12/2026 (owner): where the user dragged boxes on the org chart, by agent code. Kept in
 * this browser, so the page chart and the enlarged one show the same arrangement and a reload keeps
 * it; "Định dạng lại" forgets it and the tree lays every box out again. Only positions, no data.
 */
export type ChartPositions = Readonly<Record<string, { x: number; y: number }>>

const KEY = 'ga-crm.agent-chart.positions'
const EMPTY: ChartPositions = {}
const listeners = new Set<() => void>()
let cache: ChartPositions | null = null

const isPoint = (value: unknown): value is { x: number; y: number } =>
  typeof value === 'object' && value !== null && Number.isFinite((value as { x: unknown }).x) && Number.isFinite((value as { y: unknown }).y)

function read(): ChartPositions {
  if (cache) return cache
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(KEY) ?? '{}')
    // Whatever else is stored under the key (an older shape, a hand edit) is dropped
    cache = typeof stored === 'object' && stored !== null ? Object.fromEntries(Object.entries(stored).filter(([, point]) => isPoint(point))) : EMPTY
  } catch {
    cache = EMPTY
  }
  return cache
}

function write(next: ChartPositions): void {
  cache = next
  try {
    if (Object.keys(next).length === 0) localStorage.removeItem(KEY)
    else localStorage.setItem(KEY, JSON.stringify(next))
  } catch {
    // Private mode or a full store: the arrangement lasts until the page reloads
  }
  for (const listener of listeners) listener()
}

const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export function useChartPositions() {
  const positions = useSyncExternalStore(subscribe, read, () => EMPTY)
  return {
    positions,
    /** Keeps where these boxes were dropped. */
    place: (moved: Record<string, { x: number; y: number }>) => write({ ...read(), ...moved }),
    /** Lets the tree place these boxes again. */
    forget: (codes: readonly string[]) => write(Object.fromEntries(Object.entries(read()).filter(([code]) => !codes.includes(code)))),
    /** "Định dạng lại": every box back where the tree puts it. */
    reset: () => write(EMPTY),
  }
}
