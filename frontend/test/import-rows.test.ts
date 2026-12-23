import { describe, expect, it } from 'vitest'
import { problemsOfCells, worstOf } from '../src/lib/importRows'
import type { RowProblem } from '../src/lib/importRows'

const problem = (column: string | null, severity: RowProblem['severity']): RowProblem => ({ column, severity, code: 'x', message: 'x' })
const columns = [
  { field: 'phone', header: 'SỐ ĐIỆN THOẠI', masked: false },
  { field: 'care', header: 'Tình Trạng\nTVV', masked: false },
]

describe('the checked file as a spreadsheet (decided 23/12/2026)', () => {
  it('puts each problem on its cell, whatever the case and line breaks of the header', () => {
    const cells = problemsOfCells({ problems: [problem('Số điện thoại', 'error'), problem('Tình Trạng TVV', 'warning'), problem('SỐ ĐIỆN THOẠI', 'warning')] }, columns)
    expect(cells.get(0)?.map((item) => item.severity)).toEqual(['error', 'warning'])
    expect(cells.get(1)).toHaveLength(1)
  })

  it('leaves a problem of the whole row, or of a column the file lacks, off the cells', () => {
    expect(problemsOfCells({ problems: [problem(null, 'error'), problem('Mã đại lý', 'error')] }, columns).size).toBe(0)
  })

  it('a row is as bad as its worst problem', () => {
    expect(worstOf([])).toBe('ok')
    expect(worstOf([problem(null, 'skipped')])).toBe('skipped')
    expect(worstOf([problem(null, 'warning'), problem(null, 'error'), problem(null, 'skipped')])).toBe('error')
  })
})
