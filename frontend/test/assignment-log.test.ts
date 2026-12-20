import { describe, expect, it } from 'vitest'
import { assignmentLog } from '../src/lib/assignmentLog'
import type { HistoryRow } from '../src/lib/assignmentLog'

let n = 0
const row = (field: string, oldValue: string | null, newValue: string | null, changedAt: string, changedBy: string | null = 'u1'): HistoryRow => ({
  id: `h${(n += 1)}`,
  field,
  oldValue,
  newValue,
  changedBy,
  changedAt,
})

/** Decided 20/12/2026 (owner): who gave the lead to whom, when, and what status changed with it. */
describe('assignment log', () => {
  it('turns the history into changes of hands with the status changed in the same step', () => {
    const history = [
      row('note', null, 'x', '2026-12-17T09:30:00Z'),
      row('assignee', null, 'FC2', '2026-12-17T09:28:00Z', 'admin'),
      row('careStatus', 'DROPPED', 'CARING', '2026-12-17T09:28:00Z', 'admin'),
      row('stage', 'LOST', 'CONTACTED', '2026-12-17T09:28:00Z', 'admin'),
      row('careStatus', 'CARING', 'DROPPED', '2026-12-16T10:14:00Z'),
      row('stage', 'CONTACTED', 'LOST', '2026-12-16T10:14:00Z'),
      row('assignee', 'FC1', null, '2026-12-16T10:14:00Z'),
      row('released', null, 'DROPPED', '2026-12-16T10:14:00Z'),
      row('description', 'a', 'b', '2026-12-15T00:00:00Z'),
      row('assignee', 'FC0', 'FC1', '2026-11-22T17:00:00Z', 'head'),
      row('assignee', 'FC1', null, '2026-11-01T00:00:00Z', 'head'),
      row('assignee', 'FC1', null, '2026-12-19T01:00:00Z', null),
      row('released', null, 'IDLE', '2026-12-19T01:00:00Z', null),
    ]
    const log = assignmentLog(history)
    expect(log.map((entry) => entry.kind)).toEqual(['POOL', 'GIVEN', 'POOL', 'MOVED', 'TAKEN_BACK'])
    expect(log[0]).toMatchObject({ by: null, reason: 'IDLE', changes: [] })
    expect(log[1]).toMatchObject({ by: 'admin', from: null, to: 'FC2' })
    expect(log[1].changes.map((change) => `${change.field}:${change.newValue}`)).toEqual(['careStatus:CARING', 'stage:CONTACTED'])
    expect(log[2]).toMatchObject({ from: 'FC1', reason: 'DROPPED' })
    expect(log[2].changes.map((change) => change.newValue)).toEqual(['DROPPED', 'LOST'])
    expect(log[3]).toMatchObject({ from: 'FC0', to: 'FC1', changes: [] })
  })
})
