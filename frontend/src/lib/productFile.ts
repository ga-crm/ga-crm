import type { Cell, ParsedRow, RawSheet } from './spreadsheet'
import { PRODUCT_ROLES, RULE_STATUSES } from './types'
import type { Product, ProductRow, RuleStatus } from './types'

/** TENANT-5: POST /platform/products takes at most this many rows at once. */
export const PRODUCT_BATCH = 500

/** The same rule as the API's PRODUCT_KEY. */
export const PRODUCT_CODE = /^[A-Za-z0-9._-]{1,30}$/

/** A header or a role as written, compared without case, Vietnamese marks, spaces or underscores. */
export const headerKey = (value: string): string =>
  value
    .normalize('NFD')
    .replace(/\p{Mark}/gu, '')
    .replace(/đ/gi, 'd')
    .toLowerCase()
    .replace(/[\s_]+/g, '')

type Field = keyof ProductRow

/**
 * A row as the file gives it. IMP-5: a column the file lacks is left out, so the API keeps what the
 * product has; a blank cell of a column the file has is null and clears the value.
 */
export type ProductFileRow = Pick<ProductRow, 'productCode' | 'productName' | 'productRole'> & Partial<Omit<ProductRow, 'productCode' | 'productName' | 'productRole'>>

/** Section 19.9: the columns of 11_Products, by their header as written in the file. */
const COLUMNS: Record<string, Field> = {
  product_code: 'productCode',
  product_name: 'productName',
  product_role: 'productRole',
  category: 'category',
  min_entry_age: 'minEntryAge',
  max_entry_age: 'maxEntryAge',
  max_cover_age: 'maxCoverAge',
  gender: 'gender',
  waiting_period: 'waitingPeriod',
  key_benefits: 'keyBenefits',
  fit_rule: 'fitRule',
  trigger_event: 'triggerEvent',
  rule_status: 'ruleStatus',
}
/**
 * Decided 09/12/2026 (owner): the customer's category file, in Vietnamese. It gives the product's type
 * and no role; its other columns ("Nguồn mã", "Số dòng trong CRM") are notes and are not read.
 */
const VI_COLUMNS: Record<string, Field> = {
  'Mã sản phẩm': 'productCode',
  'Tên sản phẩm': 'productName',
  'Loại sản phẩm': 'productType',
  'Vai trò': 'productRole',
  'Nhóm quyền lợi': 'category',
}
const BY_KEY = new Map(Object.entries({ ...COLUMNS, product_type: 'productType' as const, ...VI_COLUMNS }).map(([header, field]) => [headerKey(header), field]))

/** PRD-6: only "BẢO HIỂM CHÍNH" is the main product, as the product file import reads it. */
export const roleOfType = (type: string): (typeof PRODUCT_ROLES)[number] => (headerKey(type) === headerKey('BẢO HIỂM CHÍNH') ? 'Chính' : 'Bổ trợ')

/** The required headers a sheet lacks, in the language of its own; a type stands in for the role. */
function missingOf(headers: readonly Cell[], fields: readonly (Field | null)[]): string[] {
  const vietnamese = headers.some((header) => header !== null && headerKey(String(header)) === headerKey('Mã sản phẩm'))
  const lacks = (field: Field) => !fields.includes(field)
  return [
    ...(lacks('productCode') ? [vietnamese ? 'Mã sản phẩm' : 'product_code'] : []),
    ...(lacks('productName') ? [vietnamese ? 'Tên sản phẩm' : 'product_name'] : []),
    ...(lacks('productRole') && lacks('productType') ? [vietnamese ? 'Loại sản phẩm' : 'product_role'] : []),
  ]
}

/** The API's limits on each text column. */
const MAX_LENGTH: Partial<Record<Field, number>> = {
  productName: 200,
  productType: 100,
  category: 100,
  gender: 30,
  waitingPeriod: 200,
  keyBenefits: 4000,
  fitRule: 4000,
  triggerEvent: 4000,
}
const ROLE_BY_KEY = new Map(PRODUCT_ROLES.map((role) => [headerKey(role), role]))

/** Why a row is left out; each has a label `products.problem.<reason>` in the catalogue. */
export type RowProblem = 'missingCode' | 'badCode' | 'missingName' | 'missingRole' | 'badRole' | 'missingType' | 'badAge' | 'badRuleStatus' | 'tooLong' | 'duplicate' | 'duplicateName'

export interface ProductFilePreview {
  /** The sheet the rows came from. */
  sheet: string
  /** Rows that hold anything below the header. */
  found: number
  /**
   * Rows that say again what a row above them said (same code, type, name and every other column).
   * The insurer's product file lists a product once per policy that holds it; such rows are read once.
   */
  repeated: number
  /** Valid rows, ready to send. */
  rows: ProductFileRow[]
  /** Rows left out, with the Excel row number. */
  problems: { r: number; code: string | null; reasons: RowProblem[] }[]
  /** Required headers the sheet lacks; nothing can be read without them. */
  missingHeaders: string[]
}

/** Which product field each column holds, or null for a column that is not part of 11_Products. */
export const mapHeaders = (headers: readonly Cell[]): (Field | null)[] => headers.map((header) => (header === null ? null : (BY_KEY.get(headerKey(String(header))) ?? null)))

const text = (cell: Cell | undefined): string | null => {
  if (cell === null || cell === undefined) return null
  const value = String(cell).trim()
  return value === '' ? null : value
}

/** A whole number of years, 0-120; undefined when the cell holds something else. */
function age(cell: Cell | undefined): number | null | undefined {
  const value = text(cell)
  if (value === null) return null
  if (!/^\d{1,3}$/.test(value)) return undefined
  const years = Number(value)
  return years <= 120 ? years : undefined
}

/** Checks one data row; a row is sent only when it has no problem, so the API never sees a bad one. */
export function readProductRow(fields: readonly (Field | null)[], cells: readonly Cell[]): { row: ProductFileRow; reasons: RowProblem[] } {
  const value = (field: Field) => {
    const index = fields.indexOf(field)
    return index < 0 ? undefined : cells[index]
  }
  const reasons: RowProblem[] = []
  const code = text(value('productCode'))
  if (code === null) reasons.push('missingCode')
  else if (!PRODUCT_CODE.test(code)) reasons.push('badCode')
  const name = text(value('productName'))
  if (name === null) reasons.push('missingName')
  const type = text(value('productType'))
  const roleText = text(value('productRole'))
  const role = roleText !== null ? ROLE_BY_KEY.get(headerKey(roleText)) : type !== null ? roleOfType(type) : null
  if (roleText === null && type === null) reasons.push(fields.includes('productRole') ? 'missingRole' : 'missingType')
  else if (!role) reasons.push('badRole')
  const ages = { minEntryAge: age(value('minEntryAge')), maxEntryAge: age(value('maxEntryAge')), maxCoverAge: age(value('maxCoverAge')) }
  if (Object.values(ages).some((years) => years === undefined)) reasons.push('badAge')
  const statusText = text(value('ruleStatus'))
  const ruleStatus = statusText === null ? undefined : RULE_STATUSES.find((status) => status === statusText.toUpperCase())
  if (statusText !== null && !ruleStatus) reasons.push('badRuleStatus')
  // IMP-5: only the columns the file has; undefined leaves the stored value untouched
  const optional: Partial<Record<Field, unknown>> = {}
  const put = (field: Field, read: unknown) => {
    if (fields.includes(field)) optional[field] = read
  }
  for (const field of ['productType', 'category', 'gender', 'waitingPeriod', 'keyBenefits', 'fitRule', 'triggerEvent'] as const) put(field, text(value(field)))
  for (const field of ['minEntryAge', 'maxEntryAge', 'maxCoverAge'] as const) put(field, ages[field] ?? null)
  const row: ProductFileRow = {
    productCode: code ?? '',
    productName: name ?? '',
    productRole: role ?? '',
    ...(optional as Partial<ProductRow>),
    // Left out when blank, so an update keeps the status the product has
    ...(ruleStatus && { ruleStatus: ruleStatus as RuleStatus }),
  }
  const long = Object.entries(MAX_LENGTH).some(([field, max]) => {
    const current = row[field as Field]
    return typeof current === 'string' && current.length > max
  })
  if (long) reasons.push('tooLong')
  return { row, reasons }
}

/**
 * The data rows below a header row, checked. A code repeated lower down with the same values is read
 * once (the insurer's product file has a row per policy); with other values it is a problem.
 */
export function previewProducts(sheet: string, headers: readonly Cell[], rows: readonly ParsedRow[]): ProductFilePreview {
  const fields = mapHeaders(headers)
  const missingHeaders = missingOf(headers, fields)
  const preview: ProductFilePreview = { sheet, found: rows.length, repeated: 0, rows: [], problems: [], missingHeaders }
  if (missingHeaders.length > 0) return preview
  // Each code read, with its first row when that row was valid
  const seen = new Map<string, string | null>()
  const named = new Set<string>()
  for (const { r, cells } of rows) {
    const { row, reasons } = readProductRow(fields, cells)
    if (row.productCode && seen.has(row.productCode)) {
      if (reasons.length === 0 && seen.get(row.productCode) === JSON.stringify(row)) {
        preview.repeated += 1
        continue
      }
      // The API refuses a request holding one code twice; the first row of a code wins
      reasons.push('duplicate')
    }
    // A customer's product finds its code by type and name, so two codes for one would leave it without
    const key = row.productType && row.productName ? `${headerKey(row.productType)}|${headerKey(row.productName)}` : null
    if (key && reasons.length === 0) {
      if (named.has(key)) reasons.push('duplicateName')
      named.add(key)
    }
    if (row.productCode && !seen.has(row.productCode)) seen.set(row.productCode, reasons.length === 0 ? JSON.stringify(row) : null)
    if (reasons.length > 0) preview.problems.push({ r, code: row.productCode || null, reasons })
    else preview.rows.push(row)
  }
  return preview
}

/**
 * The sheet that holds the catalogue: the first whose header row (one of the first ten) has
 * product_code or "Mã sản phẩm", preferring a sheet named like "Products". Null when no sheet has one.
 */
export function findProductSheet(sheets: readonly RawSheet[], catalogueOnly = false): ProductFilePreview | null {
  const codes = [headerKey('product_code'), headerKey('Mã sản phẩm')]
  const policy = headerKey('Số HĐBH')
  const found = sheets.flatMap((sheet) => {
    const index = sheet.rows.slice(0, 10).findIndex((row) => row.cells.some((cell) => cell !== null && codes.includes(headerKey(String(cell)))))
    if (index < 0) return []
    // Decided 10/12/2026 (owner): beside the customers' products, which name a policy and repeat the
    // codes, the catalogue is the sheet that names none
    const lines = sheet.rows[index].cells.some((cell) => cell !== null && headerKey(String(cell)) === policy)
    // "Nhập tất cả thông tin khách hàng" never takes the customers' products for the catalogue
    if (lines && catalogueOnly) return []
    return [{ sheet, index, rank: Number(lines) * 2 + Number(!/product/i.test(sheet.name)) }]
  })
  const best = found.sort((a, b) => a.rank - b.rank)[0]
  return best ? previewProducts(best.sheet.name, best.sheet.rows[best.index].cells, best.sheet.rows.slice(best.index + 1)) : null
}

/** Reads an .xlsx or .csv in the browser; the spreadsheet library loads only when a file is picked. */
export async function readProductFile(file: File, catalogueOnly = false): Promise<ProductFilePreview | null> {
  const { readWorkbook } = await import('./spreadsheet')
  const csv = /\.(csv|txt)$/i.test(file.name)
  return findProductSheet(readWorkbook(csv ? await file.text() : await file.arrayBuffer()), catalogueOnly)
}

/**
 * Products shown now under another code that the file replaces: the same name, with the same type or
 * none. Left shown, they would be offered twice for a new policy.
 */
export function replacedProducts(rows: readonly ProductFileRow[], products: readonly Product[]): Product[] {
  const codes = new Set(rows.map((row) => row.productCode))
  return products.filter(
    (product) =>
      product.active &&
      !codes.has(product.productCode) &&
      rows.some((row) => headerKey(row.productName) === headerKey(product.productName) && !!row.productType && (!product.productType || headerKey(product.productType) === headerKey(row.productType))),
  )
}

/** Rows in groups the API accepts in one request. */
export function batches<T>(rows: readonly T[], size = PRODUCT_BATCH): T[][] {
  const groups: T[][] = []
  for (let start = 0; start < rows.length; start += size) groups.push(rows.slice(start, start + size))
  return groups
}
