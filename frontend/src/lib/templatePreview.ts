import type { Cell, RawSheet } from './spreadsheet'

/** One column of a template: its Excel letter, its name and the value of the sample row under it. */
export interface TemplateColumnPreview {
  letter: string
  header: string
  example: string | null
}

export interface TemplateSheetPreview {
  name: string
  /** The Excel row that holds the column names (the client file has a title block above it). */
  headerRow: number
  columns: TemplateColumnPreview[]
}

/** Excel's column letters: A..Z, AA..AZ, ... */
export function columnLetter(index: number): string {
  let letter = ''
  for (let rest = index + 1; rest > 0; rest = Math.floor((rest - 1) / 26)) letter = String.fromCharCode(65 + ((rest - 1) % 26)) + letter
  return letter
}

const text = (cell: Cell | undefined): string | null => (cell === null || cell === undefined || String(cell).trim() === '' ? null : String(cell).trim())

/**
 * The data sheets of a template as the file holds them. The header row is the fullest of the first
 * ten rows, so a title block above it (the insurer's client file) is skipped; the row under it is the
 * sample. The data dictionary (00_README) and the lookup lists (12_Lookups) are not data sheets.
 */
export function templateSheets(sheets: readonly RawSheet[]): TemplateSheetPreview[] {
  return sheets
    .filter((sheet) => !sheet.hidden && !/^(00|12)_/.test(sheet.name.trim()))
    .flatMap((sheet) => {
      const filled = (cells: readonly Cell[]) => cells.filter((cell) => text(cell) !== null).length
      const header = sheet.rows.slice(0, 10).reduce<(typeof sheet.rows)[number] | undefined>((best, row) => (!best || filled(row.cells) > filled(best.cells) ? row : best), undefined)
      if (!header || filled(header.cells) < 2) return []
      const sample = sheet.rows.find((row) => row.r > header.r)
      const columns = header.cells.flatMap((cell, index) => {
        const name = text(cell)
        return name ? [{ letter: columnLetter(index), header: name, example: text(sample?.cells[index]) }] : []
      })
      return [{ name: sheet.name, headerRow: header.r, columns }]
    })
}
