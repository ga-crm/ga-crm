import type { DataColumns } from '../components/DataTable'

const widths = new Map<string, number>()

/**
 * The width a table header needs to show its whole title on one line: the title in the header's font
 * (14 px, weight 500), its 16 px padding on each side and the rule.
 */
function titleWidth(title: string): number {
  const font = `500 14px ${getComputedStyle(document.body).fontFamily}`
  const key = `${font}|${title}`
  let width = widths.get(key)
  if (width === undefined) {
    const context = document.createElement('canvas').getContext('2d')
    if (!context) return 0
    context.font = font
    width = Math.ceil(context.measureText(title).width) + 36
    widths.set(key, width)
  }
  return width
}

/**
 * Decided 07/12/2026 (owner): a header shows its whole title, on one line. Each column is widened to
 * its title when the title is the wider of the two.
 */
export function fitTitles<T>(columns: DataColumns<T>): DataColumns<T> {
  return columns.map((column) => {
    if (typeof column.title !== 'string') return column
    return { ...column, width: Math.max(Number(column.width ?? 0), titleWidth(column.title)), title: <span className="whitespace-nowrap">{column.title}</span> }
  })
}

/** The width a table's columns add up to, for `DataTable`'s `minWidth`. */
export const columnsWidth = <T,>(columns: DataColumns<T>, extra = 0) => columns.reduce((sum, column) => sum + Number(column.width ?? 0), extra)
