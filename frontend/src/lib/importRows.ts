import type { ImportRowsPage, ImportRowView } from './types'

/**
 * Decided 23/12/2026 (owner): a checked file reads as a spreadsheet, and what the check found is
 * marked on the very cell: red for an error, amber for a warning. Pure, so the tests cover it.
 */
export type RowProblem = ImportRowView['problems'][number]
export type RowState = RowProblem['severity'] | 'ok'

const RANK: Record<RowState, number> = { error: 3, warning: 2, skipped: 1, ok: 0 }
/** Headers of GA files break lines and vary in case ("Tình Trạng\nTVV"). */
const plain = (text: string) => text.replace(/\s+/g, ' ').trim().toLowerCase()

/** The most serious of these problems; `ok` when there is none. */
export const worstOf = (problems: readonly RowProblem[]): RowState =>
  problems.reduce<RowState>((worst, { severity }) => (RANK[severity] > RANK[worst] ? severity : worst), 'ok')

/** The problems on each cell of a row, by the column's position. */
export function problemsOfCells(row: Pick<ImportRowView, 'problems'>, columns: ImportRowsPage['columns']): Map<number, RowProblem[]> {
  const found = new Map<number, RowProblem[]>()
  for (const problem of row.problems) {
    const at = problem.column === null ? -1 : columns.findIndex((column) => plain(column.header) === plain(problem.column!))
    if (at >= 0) found.set(at, [...(found.get(at) ?? []), problem])
  }
  return found
}
