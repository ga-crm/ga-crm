/**
 * Decided 15/12/2026 (owner): a table column is as wide as its content needs, and a column of agent
 * (employee) names shows every name whole, on one line. Widths are measured in the table's own font
 * (14 px, DataTable's `cellFontSize`), so they follow the text instead of a guess.
 */

/** A cell's padding (16 px a side, DataTable's `cellPaddingInline`), its rule, and a little slack. */
export const CELL_FRAME = 36
/** The sort arrows beside a sortable column's title, and their gap. */
export const SORTER_WIDTH = 20

let canvas: HTMLCanvasElement | undefined

/** A text's width in the table's font: weight 500 for titles, 400 for cells. */
export function textWidth(text: string, weight = 400): number {
  canvas ??= document.createElement('canvas')
  const context = canvas.getContext('2d')
  if (!context) return text.length * 8
  context.font = `${weight} 14px ${getComputedStyle(document.body).fontFamily}`
  return Math.ceil(context.measureText(text).width)
}

/** The narrowest width that holds a title on at most two lines, split between words. */
export function twoLineWidth(title: string, weight = 500): number {
  const words = title.split(/\s+/)
  let best = textWidth(title, weight)
  for (let cut = 1; cut < words.length; cut++) {
    best = Math.min(best, Math.max(textWidth(words.slice(0, cut).join(' '), weight), textWidth(words.slice(cut).join(' '), weight)))
  }
  return best
}

/** A title up to this wide (about three words) stays on one line; a longer one folds onto two. */
export const ONE_LINE_TITLE = 112

/**
 * Decided 15/12/2026 (owner, "thử dãn ra"): the room a column's title needs. A short title reads on
 * one line ("Tổng lead", "Đã liên hệ"); a long one folds onto two balanced lines.
 */
export function titleWidth(title: string, weight = 500): number {
  const oneLine = textWidth(title, weight)
  return oneLine <= ONE_LINE_TITLE ? oneLine : twoLineWidth(title, weight)
}

/**
 * The width of a column that shows each text whole on one line: the widest text and the cell's frame,
 * never under `min` (the column's title, folded on two lines, decides it when the texts are short)
 * and never over `max`. Pass every value the column can show (all of a GA's agents, not only the
 * page's), so the column does not change width from one page to the next.
 */
export function fitColumn(texts: readonly (string | null | undefined)[], { min = 80, max = 360, extra = 0 }: { min?: number; max?: number; extra?: number } = {}): number {
  const widest = Math.max(0, ...texts.filter((text): text is string => !!text).map((text) => textWidth(text)))
  return Math.min(max, Math.max(min, widest + CELL_FRAME + extra))
}
