import { contractSheet, readProductFile } from './contractFile'
import type { ContractFile, ContractSheet } from './contractFile'
import type { Cell, ParsedRow, RawSheet } from './spreadsheet'
import { columnLetter } from './templatePreview'

/**
 * Decided 09/12/2026 (owner), confirmed 10/12/2026: the "Sản phẩm" sheet of the three-sheet client
 * file names each line's product by "Mã sản phẩm", and the "Loại sản phẩm" sheet lists those codes
 * with their name, type and base code. Sheets are found by their headers, not their names. A code
 * the catalogue lacks never blocks the file: the import queues it for the GA director or Admin.
 */
export interface ClientBookLines extends ContractFile {
  /** Codes the "Loại sản phẩm" sheet lists; null when the workbook has no such sheet. */
  catalogueCodes: number | null
  /** Codes product lines use that the "Loại sản phẩm" sheet does not list. */
  missingCodes: string[]
  /** Product lines without a code: found by type and name, as the product file is. */
  uncoded: number
}

const HEADER_SEARCH_ROWS = 10
const normal = (value: Cell): string => (value === null ? '' : String(value).normalize('NFC').replace(/\s+/g, ' ').trim().toLowerCase())
const textOf = (value: Cell): string | null => {
  const text = value === null ? '' : String(value).trim()
  return text === '' ? null : text
}

interface CatalogueEntry {
  name: string | null
  type: string | null
  base: string | null
}

/** The "Loại sản phẩm" sheet and its header row: a code, a type and a name, and no policy number. */
function catalogueAt(sheets: readonly RawSheet[]): { sheet: RawSheet; at: number } | null {
  for (const sheet of sheets) {
    const at = sheet.rows.slice(0, HEADER_SEARCH_ROWS).findIndex((row) => {
      const names = row.cells.map(normal)
      return ['mã sản phẩm', 'loại sản phẩm', 'tên sản phẩm'].every((name) => names.includes(name)) && !names.includes('số hđbh')
    })
    if (at >= 0) return { sheet, at }
  }
  return null
}

/** The "Loại sản phẩm" sheet by code. */
function readCatalogue(sheets: readonly RawSheet[]): Map<string, CatalogueEntry> | null {
  const found = catalogueAt(sheets)
  if (found) {
    const { sheet, at } = found
    const header = sheet.rows[at].cells.map(normal)
    const cell = (row: ParsedRow, name: string): Cell => {
      const index = header.indexOf(name)
      return index < 0 ? null : (row.cells[index] ?? null)
    }
    const catalogue = new Map<string, CatalogueEntry>()
    for (const row of sheet.rows.slice(at + 1)) {
      const code = textOf(cell(row, 'mã sản phẩm'))
      if (!code || catalogue.has(code)) continue
      catalogue.set(code, { name: textOf(cell(row, 'tên sản phẩm')), type: textOf(cell(row, 'loại sản phẩm')), base: textOf(cell(row, 'mã sản phẩm gốc')) })
    }
    return catalogue
  }
  return null
}

/** The "Loại sản phẩm" sheet as the spreadsheet view shows it: every column, a code per row. */
function catalogueSheet(sheets: readonly RawSheet[]): ContractSheet | null {
  const found = catalogueAt(sheets)
  if (!found) return null
  const { sheet, at } = found
  const header = sheet.rows[at].cells
  const used = header.map((cell, index) => (textOf(cell) === null ? -1 : index)).filter((index) => index >= 0)
  const headers = used.map((index) => String(header[index]).trim())
  const code = headers.findIndex((name) => normal(name) === 'mã sản phẩm')
  const rows = sheet.rows
    .slice(at + 1)
    .map((row) => ({ r: row.r, cells: used.map((index) => textOf(row.cells[index] ?? null)), owner: `row:${row.r}` }))
    .filter((row) => row.cells[code] !== null)
  return { kind: 'types', reportDate: null, agentCode: null, agentName: null, headers, letters: used.map(columnLetter), ownerColumns: [], rows }
}

/**
 * Decided 10/12/2026 (owner): the sheets of a client workbook to look at before it is checked, in
 * the order of the three-sheet file: Khách hàng (the contract list, or else the client list),
 * Sản phẩm, Loại sản phẩm. A one-sheet file gives one.
 */
export function bookSheets(sheets: readonly RawSheet[]): ContractSheet[] {
  const clients = contractSheet(sheets, 'contracts') ?? contractSheet(sheets, 'clients')
  return [clients, contractSheet(sheets, 'products'), catalogueSheet(sheets)].filter((sheet): sheet is ContractSheet => sheet !== null)
}

/**
 * The product lines of a workbook as a 04_Policy_Products sheet, each with its code, or null when
 * it has no "Sản phẩm" sheet. A blank name or type of a line is taken from the "Loại sản phẩm" row
 * of its code, and that row's base code goes along for the reviewer.
 */
export function readClientBookLines(sheets: readonly RawSheet[]): ClientBookLines | null {
  const lines = readProductFile(sheets)
  if (!lines) return null
  const catalogue = readCatalogue(sheets)
  const [sheet] = lines.sheets
  const at = (name: string) => sheet.headers.indexOf(name)
  const [code, name, type] = [at('product_code'), at('Tên sản phẩm'), at('Loại sản phẩm')]
  const missing = new Set<string>()
  let uncoded = 0
  const rows = sheet.rows.map((row) => {
    const cells = [...row.cells]
    const key = textOf(cells[code])
    if (!key) uncoded++
    const entry = key ? catalogue?.get(key) : undefined
    if (key && catalogue && !entry) missing.add(key)
    cells[name] = textOf(cells[name]) ?? entry?.name ?? null
    cells[type] = textOf(cells[type]) ?? entry?.type ?? null
    return { r: row.r, cells: [...cells, entry?.base ?? null] }
  })
  return {
    ...lines,
    sheets: [{ name: sheet.name, headers: [...sheet.headers, 'Mã sản phẩm gốc'], rows }],
    catalogueCodes: catalogue?.size ?? null,
    missingCodes: [...missing].sort(),
    uncoded,
  }
}
