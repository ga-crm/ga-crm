/**
 * Decided 20/12/2026 (owner): "Lịch sử phân công" on the lead page. Each time the lead changed hands
 * (given, moved, taken back, back to the pool) is one entry: when, who did it, from whom to whom,
 * and the status changes made in the same step (a "Chốt xịt" that sent it to the pool, a care
 * started over when it was given out again). Built from the lead's history, which already holds it.
 */
export interface HistoryRow {
  id: string
  field: string
  oldValue: string | null
  newValue: string | null
  changedBy: string | null
  changedAt: string
  imported?: boolean
}

export type AssignmentKind = 'GIVEN' | 'MOVED' | 'POOL' | 'TAKEN_BACK'

export interface AssignmentEntry {
  id: string
  at: string
  by: string | null
  imported: boolean
  kind: AssignmentKind
  from: string | null
  to: string | null
  /** Why it went back to the pool (`released`), when it did. */
  reason: string | null
  /** The status fields changed in the same step, in the order they were written. */
  changes: HistoryRow[]
}

/** The fields that say where the lead stands, shown beside a change of hands. */
export const STATUS_FIELDS: readonly string[] = ['careStatus', 'stage', 'interest', 'lostReason']

export function assignmentLog(history: readonly HistoryRow[]): AssignmentEntry[] {
  const steps = new Map<string, HistoryRow[]>()
  for (const row of history) {
    const key = `${row.changedAt}|${row.changedBy ?? ''}`
    steps.set(key, [...(steps.get(key) ?? []), row])
  }
  const entries: AssignmentEntry[] = []
  for (const rows of steps.values()) {
    const hand = rows.find((row) => row.field === 'assignee')
    const released = rows.find((row) => row.field === 'released')
    if (!hand && !released) continue
    const from = hand?.oldValue ?? null
    const to = hand?.newValue ?? null
    entries.push({
      id: (hand ?? released)!.id,
      at: rows[0].changedAt,
      by: rows[0].changedBy,
      imported: rows.some((row) => row.imported),
      kind: released ? 'POOL' : to === null ? 'TAKEN_BACK' : from === null ? 'GIVEN' : 'MOVED',
      from,
      to,
      reason: released?.newValue ?? null,
      changes: rows.filter((row) => STATUS_FIELDS.includes(row.field)),
    })
  }
  // Newest first, as the rest of the history
  return entries.toSorted((a, b) => b.at.localeCompare(a.at))
}
