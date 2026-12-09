import type { Cell, ParsedRow, ParsedSheet, RawSheet } from './spreadsheet'
import { columnLetter } from './templatePreview'

/**
 * Decided 03/12/2026 (owner): the insurer's "DANH SÁCH HỢP ĐỒNG CÒN HIỆU LỰC CÁ NHÂN" is the client
 * file of the CRM. One sheet: a title, "Ngày báo cáo: dd/mm/yyyy", "FC: <code> - <name>" and
 * "Tổng số sản phẩm: N" above the header row, then a policy per row, its policy owner's details on
 * the same row. Decided 10/12/2026 (owner): the 30 columns of their real file, in this order; the
 * export writes the same ones (backend contract-file.constants.ts).
 */
export const CONTRACT_FILE_HEADERS = [
  'STT',
  'Số HĐBH',
  'Bên mua BH',
  'NĐBH chính',
  'Tình trạng',
  'Ngày hiệu lực',
  'Ngày đáo hạn',
  'Tỉ lệ chia',
  'Định kỳ đóng phí',
  'Phí dự tính định kỳ',
  'Phí định kỳ/cơ bản định kỳ',
  'Đã có người thụ hưởng',
  'Mã Khách Hàng',
  'Điện thoại di động',
  'Nhóm Khách Hàng',
  'Tổng HĐ còn hiệu lực',
  'Tổng HĐ mất hiệu lực',
  'Ngày Sinh',
  'Giới Tính',
  'Tình Trạng Hôn Nhân',
  'Email',
  'Địa Chỉ',
  'Sử dụng D-Connect',
  'Thời gian đăng nhập D-Connect gần nhất',
  'Đăng ký eKYC',
  'Thời gian đăng ký eKYC',
  'Lịch sử chăm sóc',
  'Tỉnh/ Thành phố',
  'Phí cơ bản các kỳ trước chưa đóng',
  'Nợ APL(Vay đóng phí + Lãi)',
] as const

/**
 * A column of the Success import's sheet and the names the file may give it, first match wins;
 * names match whatever their case and spacing. The older layouts still read: the 24 columns of
 * 07/12/2026 and the 28 of 03/12/2026.
 */
type ColumnMap = readonly [target: string, ...sources: string[]]

/**
 * The file's columns as the Success import's sheets name them: the policy part goes to 03_Policies
 * (the owner's client code as "Mã KH BMBH", the uploader as "Mã đại lý"), the owner's part to
 * 02_Clients, once per client. "Tuổi" is not read: the age follows the birth date.
 */
const POLICY_COLUMNS: readonly ColumnMap[] = [
  ['Số HĐBH', 'Số HĐBH'],
  ['Mã KH BMBH', 'Mã khách hàng'],
  ['Bên mua BH', 'Bên mua BH'],
  ['NĐBH chính', 'Người được BH chính', 'NĐBH chính'],
  ['Tình trạng', 'Tình Trạng'],
  ['Ngày hiệu lực', 'Ngày hiệu lực'],
  ['Ngày đáo hạn', 'Ngày đáo hạn'],
  ['Tỉ lệ chia', 'Tỉ lệ chia'],
  ['Định kỳ đóng phí', 'Định kỳ đóng phí'],
  ['Phí dự tính định kỳ', 'Phí dự tính định kỳ'],
  ['Phí định kỳ/cơ bản định kỳ', 'Phí định kỳ/cơ bản định kỳ'],
  ['Phí cơ bản các kỳ trước chưa đóng', 'Phí cơ bản các kỳ trước chưa đóng'],
  ['Nợ APL(Vay đóng phí + Lãi)', 'Nợ APL(Vay đóng phí + Lãi)'],
  ['Đã có người thụ hưởng', 'Đã có người thụ hưởng'],
]

const CLIENT_COLUMNS: readonly ColumnMap[] = [
  ['Mã Khách Hàng', 'Mã khách hàng'],
  ['Bên Mua BH', 'Bên mua BH'],
  ['Tỉnh/ Thành phố', 'Tỉnh/ Thành Phố', 'Tỉnh/Thành phố', 'Tỉnh / Thành phố'],
  ['Nhóm Khách Hàng', 'Nhóm khách hàng'],
  ['Ngày Sinh', 'Ngày sinh'],
  ['Điện thoại di động', 'SĐT', 'Điện thoại di động', 'Số điện thoại'],
  ['Tình Trạng Hôn Nhân', 'Tình Trạng Hôn Nhân'],
  ['Sử dụng D-Connect', 'Sử dụng D-Connect'],
  ['Đăng ký eKYC', 'Đăng ký eKYC', 'Đăng ký eKYC (có/chưa)'],
  ['Thời gian đăng ký eKYC', 'Thời gian đăng ký eKYC', 'Thời gian đăng ký eKYC (23/9/26 08:11)'],
  // In the 30- and 28-column layouts; the 24-column one leaves them to the client page
  ['Tổng HĐ còn hiệu lực', 'Tổng HĐ còn hiệu lực'],
  ['Tổng HĐ mất hiệu lực', 'Tổng HĐ mất hiệu lực'],
  ['Giới Tính', 'Giới Tính'],
  ['Email', 'Email'],
  ['Điện Thoại Nhà', 'Điện Thoại Nhà'],
  ['Địa Chỉ', 'Địa Chỉ'],
  ['Thời gian đăng nhập D-Connect gần nhất', 'Thời gian đăng nhập D-Connect gần nhất'],
  // Decided 10/12/2026: the 30-column file calls the care note "Lịch sử chăm sóc"
  ['thông tin chăm sóc', 'Lịch sử chăm sóc', 'thông tin chăm sóc'],
]

const targetOf = ([target]: ColumnMap) => target
const sourcesOf = ([, ...sources]: ColumnMap) => sources

export interface ContractFile {
  /**
   * `contracts`: the policy list, policies with their owners. `clients`: decided 07/12/2026, the
   * insurer's "Danh sách khách hàng", the owners' details only, matched by client code. `products`:
   * decided 07/12/2026, the products of each policy, matched by policy number.
   */
  kind: 'contracts' | 'clients' | 'products'
  /** The products the file lists; 0 unless it is the product file. */
  products: number
  /** The clients the file names, once per client code. */
  clients: number
  /** "Ngày báo cáo", as YYYY-MM-DD: the snapshot date of the import. */
  reportDate: string | null
  /** "FC: <code> - <name>": the agent every policy of the file belongs to. */
  agentCode: string | null
  agentName: string | null
  /** "Tổng số sản phẩm", as the file states it. */
  stated: number | null
  /** The policies the file holds. */
  policies: number
  /** The file as the Success import's 02_Clients and 03_Policies, with the file's own row numbers. */
  sheets: ParsedSheet[]
}

/** Section 19.1: ignores case, extra spaces (line breaks too) and composition form. */
const normal = (value: Cell): string =>
  value === null ? '' : String(value).normalize('NFC').replace(/\s+/g, ' ').trim().toLowerCase()

const HEADER_SEARCH_ROWS = 10

/**
 * The row of a sheet that heads a contract file: it names the policy number and the client code.
 * Decided 07/12/2026: with `clients`, the client list instead: the client code and the owner's
 * name, no policy number.
 */
function headerRowOf(sheet: RawSheet, kind: ContractFile['kind'] = 'contracts'): number {
  return sheet.rows.slice(0, HEADER_SEARCH_ROWS).findIndex((row) => {
    const names = row.cells.map(normal)
    // The product file repeats the policy number and the client code, so it is told apart first
    const products = names.includes('số hđbh') && names.includes('tên sản phẩm') && PRODUCT_NUMBER.some((name) => names.includes(normal(name)))
    if (kind === 'products') return products
    if (products || !names.includes('mã khách hàng')) return false
    return kind === 'contracts' ? names.includes('số hđbh') : !names.includes('số hđbh') && names.includes('bên mua bh')
  })
}

/**
 * Decided 07/12/2026 (owner): the insurer's "Danh sách khách hàng" fills the details the policy list
 * lacks. Its columns as 02_Clients names them; "Phường/ Xã", "Biệt danh" and "Điểm Thưởng" are not
 * kept. Its two addresses give the province of the first, or else the second.
 */
/** A Success workbook of sheets 01-07 (its 02_Clients has the same columns): it goes in as it is. */
const isSuccessWorkbook = (sheets: readonly RawSheet[]) => sheets.some((sheet) => /^0\d_/.test(sheet.name.trim()))

/** "STT SP": the product's place on its policy, with the policy number its key. */
const PRODUCT_NUMBER = ['STT SP', 'Số thứ tự sản phẩm', 'STT sản phẩm']

/**
 * Decided 07/12/2026 (owner): the insurer's product file as 04_Policy_Products names its columns. The
 * client code, the owner, the main insured and the phone are in the client file already: the API checks
 * them against it and never stores them twice.
 */
const PRODUCT_COLUMNS: readonly ColumnMap[] = [
  ['Số HĐBH', 'Số HĐBH'],
  ['Mã Khách Hàng', 'Mã khách hàng'],
  ['Bên mua BH', 'Bên mua BH', 'Bên mua bảo hiểm'],
  ['NĐBH chính', 'NĐBH chính', 'Người được BH chính', 'Người được bảo hiểm chính'],
  ['Điện thoại di động', 'Điện thoại di động', 'Số điện thoại', 'SĐT'],
  ['STT SP', ...PRODUCT_NUMBER],
  ['Loại sản phẩm', 'Loại sản phẩm'],
  ['Tên sản phẩm', 'Tên sản phẩm'],
  ['Người được BH của sản phẩm', 'Người được BH của sản phẩm', 'Người được bảo hiểm của sản phẩm'],
  ['Số tiền bảo hiểm', 'Số tiền bảo hiểm'],
  ['Phí định kỳ/cơ bản định kỳ', 'Phí định kỳ/cơ bản định kỳ'],
  ['Tình trạng', 'Tình trạng sản phẩm', 'Tình trạng'],
  // Decided 09/12/2026 (confirmed 10/12/2026): a line with its code is that product, known to the catalogue or not
  ['product_code', 'Mã sản phẩm'],
]
/** The digits of each code; the file stores them as numbers, which lose their leading zeros (DATA-1). */
const PRODUCT_CODES: Readonly<Record<string, number>> = { 'Số HĐBH': 9, 'Mã Khách Hàng': 10 }

/** The insurer's product file in a workbook, as a 04_Policy_Products sheet, or null when it holds none. */
export function readProductFile(sheets: readonly RawSheet[]): ContractFile | null {
  if (isSuccessWorkbook(sheets)) return null
  for (const sheet of sheets) {
    const at = headerRowOf(sheet, 'products')
    if (at < 0) continue
    const header = sheet.rows[at].cells.map(normal)
    const places = PRODUCT_COLUMNS.map((map) => sourcesOf(map).map((name) => header.indexOf(normal(name))).find((index) => index >= 0) ?? -1)
    const rows = sheet.rows
      .slice(at + 1)
      .map((row) => ({
        r: row.r,
        cells: PRODUCT_COLUMNS.map((map, index): Cell => {
          const value = places[index] < 0 ? null : (row.cells[places[index]] ?? null)
          const digits = PRODUCT_CODES[targetOf(map)]
          return digits && typeof value === 'number' ? String(value).padStart(digits, '0') : value
        }),
      }))
      .filter((row) => row.cells[0] !== null)
    const distinct = (index: number) => new Set(rows.flatMap((row) => row.cells[index] ?? [])).size
    return {
      kind: 'products',
      ...preamble(sheet.rows.slice(0, at)),
      products: rows.length,
      policies: distinct(0),
      clients: distinct(1),
      sheets: [{ name: '04_Policy_Products', headers: PRODUCT_COLUMNS.map(targetOf), rows }],
    }
  }
  return null
}

const CLIENT_LIST_COLUMNS: readonly ColumnMap[] = [
  ['Mã Khách Hàng', 'Mã khách hàng'],
  ['Bên Mua BH', 'Bên mua BH'],
  ['Tỉnh/ Thành phố', 'Tỉnh/ Thành phố 1', 'Tỉnh/ Thành phố', 'Tỉnh/ Thành phố 2'],
  ['Nhóm Khách Hàng', 'Nhóm khách hàng'],
  ['Tổng HĐ còn hiệu lực', 'Tổng HĐ còn hiệu lực'],
  ['Tổng HĐ mất hiệu lực', 'Tổng HĐ mất hiệu lực'],
  ['Ngày Sinh', 'Ngày sinh'],
  ['Điện thoại di động', 'SĐT', 'Điện thoại di động', 'Số điện thoại'],
  ['Tình Trạng Hôn Nhân', 'Tình Trạng Hôn Nhân'],
  ['Sử dụng D-Connect', 'Sử dụng D-Connect'],
  ['Thời gian đăng nhập D-Connect gần nhất', 'Thời gian đăng nhập D-Connect gần nhất'],
  ['Đã cập nhật Căn cước', 'Đã cập nhật Căn cước'],
  ['Đăng ký eKYC', 'Đăng ký eKYC', 'Đăng ký eKYC (có/chưa)'],
  ['Thời gian đăng ký eKYC', 'Thời gian đăng ký eKYC'],
]

/**
 * The insurer's client list in a workbook, as a 02_Clients sheet (decided 07/12/2026), or null when
 * it holds none. One row per client code, the first one when a code repeats; a blank cell stays
 * blank, so the import never clears what is stored.
 */
export function readClientListFile(sheets: readonly RawSheet[]): ContractFile | null {
  if (isSuccessWorkbook(sheets)) return null
  for (const sheet of sheets) {
    const at = headerRowOf(sheet, 'clients')
    if (at < 0) continue
    const header = sheet.rows[at].cells.map(normal)
    const cell = (row: ParsedRow, ...names: string[]): Cell =>
      names.map((name) => header.indexOf(normal(name))).filter((index) => index >= 0).map((index) => row.cells[index] ?? null).find((value) => value !== null && String(value).trim() !== '') ?? null
    const seen = new Set<string>()
    const rows: ParsedRow[] = []
    for (const row of sheet.rows.slice(at + 1)) {
      const code = cell(row, 'Mã khách hàng')
      if (code === null || seen.has(String(code))) continue
      seen.add(String(code))
      rows.push({ r: row.r, cells: CLIENT_LIST_COLUMNS.map((map) => cell(row, ...sourcesOf(map))) })
    }
    return {
      kind: 'clients',
      ...preamble(sheet.rows.slice(0, at)),
      products: 0,
      policies: 0,
      clients: rows.length,
      sheets: [{ name: '02_Clients', headers: CLIENT_LIST_COLUMNS.map(targetOf), rows }],
    }
  }
  return null
}

/** The lines above the header: report date, FC, and the number of policies. */
function preamble(rows: readonly ParsedRow[]) {
  const lines = rows.flatMap((row) => row.cells.filter((cell): cell is string | number => cell !== null).map(String))
  let reportDate: string | null = null
  let agentCode: string | null = null
  let agentName: string | null = null
  let stated: number | null = null
  for (const line of lines) {
    const date = /^ngày báo cáo\s*:\s*(\d{1,2})\/(\d{1,2})\/(\d{4})/i.exec(line.normalize('NFC').trim())
    if (date) reportDate = `${date[3]}-${date[2].padStart(2, '0')}-${date[1].padStart(2, '0')}`
    const agent = /^fc\s*:\s*(\d+)\s*(?:-\s*(.+))?$/i.exec(line.trim())
    if (agent) {
      agentCode = agent[1]
      agentName = agent[2]?.trim() || null
    }
    const total = /^tổng số sản phẩm\s*:\s*(\d+)/i.exec(line.normalize('NFC').trim())
    if (total) stated = Number(total[1])
  }
  return { reportDate, agentCode, agentName, stated }
}

/**
 * The contract file in a workbook, or null when it holds none. Each data row gives a 03_Policies row
 * (the FC of the file as its agent) and, for the first row of each client code, a 02_Clients row.
 * A row keeps the Excel row number it has in the file, so errors point at the right line.
 */
export function readContractFile(sheets: readonly RawSheet[], owner?: string | null): ContractFile | null {
  for (const sheet of sheets) {
    const at = headerRowOf(sheet)
    if (at < 0) continue
    const header = sheet.rows[at].cells.map(normal)
    const column = (name: string) => header.indexOf(normal(name))
    const cell = (row: ParsedRow, ...names: string[]): Cell => {
      const index = names.map(column).find((found) => found >= 0) ?? -1
      return index < 0 ? null : (row.cells[index] ?? null)
    }
    const info = preamble(sheet.rows.slice(0, at))
    // A data row names a policy; totals or notes under the table do not
    const data = sheet.rows.slice(at + 1).filter((row) => cell(row, 'Số HĐBH') !== null)
    const policyRows = data.map((row) => ({
      r: row.r,
      // Decided 06/12/2026 (owner): the policies are the uploader's, whatever FC the file names; the
      // API holds to it as well
      cells: [...POLICY_COLUMNS.map((map) => cell(row, ...sourcesOf(map))), owner ?? info.agentCode],
    }))
    const seen = new Set<string>()
    const clientRows: ParsedRow[] = []
    for (const row of data) {
      const code = cell(row, 'Mã khách hàng')
      if (code === null || seen.has(String(code))) continue
      seen.add(String(code))
      // A blank cell stays blank: the import never clears a field, and people fill it on the client page
      clientRows.push({ r: row.r, cells: CLIENT_COLUMNS.map((map) => cell(row, ...sourcesOf(map))) })
    }
    return {
      kind: 'contracts',
      ...info,
      products: 0,
      policies: data.length,
      clients: clientRows.length,
      sheets: [
        { name: '02_Clients', headers: CLIENT_COLUMNS.map(targetOf), rows: clientRows },
        { name: '03_Policies', headers: [...POLICY_COLUMNS.map(targetOf), 'Mã đại lý'], rows: policyRows },
      ],
    }
  }
  return null
}

/** One row of the file as the spreadsheet view shows it: every cell as text, in the file's columns. */
export interface ContractSheetRow {
  /** The Excel row number in the file, which errors point at. */
  r: number
  cells: (string | null)[]
  /** The policy owner the row belongs to: their client code; without one, their name and date of birth. */
  owner: string
}

/** Decided 06/12/2026: the contract file as a spreadsheet, columns as the file writes them. */
export interface ContractSheet {
  /**
   * Decided 07/12/2026: the client list shows too, a client per row and no policies. Decided
   * 10/12/2026: `types`, the "Loại sản phẩm" sheet of the three-sheet file, a code per row.
   */
  kind: ContractFile['kind'] | 'types'
  reportDate: string | null
  agentCode: string | null
  agentName: string | null
  headers: string[]
  /** Each header's column in the file, as Excel names it (A, B, ...); empty columns are left out. */
  letters: string[]
  /** Indexes of the columns that describe the policy owner (merged across their policies). */
  ownerColumns: number[]
  rows: ContractSheetRow[]
}

/** The owner's columns: "Bên mua BH", "Tuổi" (older files) and every column the 02_Clients part takes. */
const OWNER_SOURCES = new Set(['Bên mua BH', 'Tuổi', 'Phường/ Xã', ...CLIENT_COLUMNS.flatMap(sourcesOf)].map((name) => normal(name)))

/** The policy's columns of the product file: the first five, the same on each of its products. */
const PRODUCT_POLICY_SOURCES = new Set(PRODUCT_COLUMNS.slice(0, 5).flatMap(sourcesOf).map((name) => normal(name)))

const text = (value: Cell): string | null => (value === null || String(value).trim() === '' ? null : String(value))

/**
 * The contract file of a workbook as rows to look at (decided 06/12/2026), or null when it holds
 * none. Policies of one owner are brought together, owners in the order they first appear, so each
 * owner's details can be merged across their policies, as the insurer's report does.
 */
export function contractSheet(sheets: readonly RawSheet[], only?: ContractFile['kind']): ContractSheet | null {
  for (const sheet of sheets) {
    // Decided 07/12/2026: the client list shows the same way, a client per row
    const kind: ContractFile['kind'] = headerRowOf(sheet) >= 0 ? 'contracts' : headerRowOf(sheet, 'products') >= 0 ? 'products' : 'clients'
    // Decided 10/12/2026: the three-sheet file shows each of its sheets on its own
    if (only && kind !== only) continue
    if (kind !== 'contracts' && isSuccessWorkbook(sheets)) continue
    const at = headerRowOf(sheet, kind)
    if (at < 0) continue
    const header = sheet.rows[at].cells
    const used = header.map((cell, index) => (text(cell) === null ? -1 : index)).filter((index) => index >= 0)
    const headers = used.map((index) => String(header[index]).trim())
    const at_ = (wanted: string) => headers.findIndex((name) => normal(name) === normal(wanted))
    const policy = at_('Số HĐBH')
    const code = at_('Mã khách hàng')
    const buyer = at_('Bên mua BH')
    const born = at_('Ngày sinh')
    const data = sheet.rows
      .slice(at + 1)
      .map((row) => ({ r: row.r, cells: used.map((index) => text(row.cells[index] ?? null)) }))
      .filter((row) => row.cells[policy < 0 ? code : policy] !== null)
    const groups = new Map<string, ContractSheetRow[]>()
    for (const row of data) {
      // No client code (a client entered by hand): the same name and date of birth are one person,
      // as the CRM decides when adding a client on a policy; a row with no name stands alone
      const name = buyer < 0 ? null : row.cells[buyer]
      // The product file groups by policy: its products share the policy's cells
      const owner = (kind === 'products' ? row.cells[policy] : null) ?? row.cells[code] ?? (name ? `name:${normal(name)}|${born < 0 ? '' : (row.cells[born] ?? '')}` : `row:${row.r}`)
      groups.set(owner, [...(groups.get(owner) ?? []), { ...row, owner }])
    }
    return {
      kind,
      ...preamble(sheet.rows.slice(0, at)),
      headers,
      letters: used.map(columnLetter),
      ownerColumns: headers.map((name, index) => ((kind === 'products' ? PRODUCT_POLICY_SOURCES : OWNER_SOURCES).has(normal(name)) ? index : -1)).filter((index) => index >= 0),
      rows: [...groups.values()].flat(),
    }
  }
  return null
}

/** Where each row stands in its owner's run of rows, for merged cells: rows to span, or 0 to skip. */
export function ownerSpans(rows: readonly ContractSheetRow[]): number[] {
  return rows.map((row, index) => {
    if (index > 0 && rows[index - 1].owner === row.owner) return 0
    let size = 1
    while (rows[index + size]?.owner === row.owner) size++
    return size
  })
}

/** How many of the given rows each owner holds (the "Số HĐ" column). */
export function policyCounts(rows: readonly ContractSheetRow[]): Map<string, number> {
  const counts = new Map<string, number>()
  for (const row of rows) counts.set(row.owner, (counts.get(row.owner) ?? 0) + 1)
  return counts
}

export interface CellProblem {
  severity: 'error' | 'warning' | 'skipped'
  message: string
}

/**
 * The errors "Kiểm tra file" found, on the cells of the file: rows are already the file's own, and
 * the column of the 02_Clients / 03_Policies part goes back to the file's header. A problem with no
 * column, or one the file has no header for (the file's FC), belongs to the whole row (index -1).
 */
export function problemsByCell(
  problems: readonly { sheet: string; row: number; column: string | null; severity: CellProblem['severity']; messageVi: string }[],
  headers: readonly string[],
): Map<string, CellProblem[]> {
  const sourcesBy = new Map<string, string[]>([
    ...POLICY_COLUMNS.map((map) => [`03_policies:${normal(targetOf(map))}`, sourcesOf(map)] as const),
    ...CLIENT_COLUMNS.map((map) => [`02_clients:${normal(targetOf(map))}`, sourcesOf(map)] as const),
    ...PRODUCT_COLUMNS.map((map) => [`04_policy_products:${normal(targetOf(map))}`, sourcesOf(map)] as const),
  ])
  const found = new Map<string, CellProblem[]>()
  for (const problem of problems) {
    const sources = problem.column === null ? [] : (sourcesBy.get(`${problem.sheet.trim().toLowerCase()}:${normal(problem.column)}`) ?? [])
    const index = sources.map((source) => headers.findIndex((name) => normal(name) === normal(source))).find((at) => at >= 0) ?? -1
    const key = `${problem.row}:${index}`
    found.set(key, [...(found.get(key) ?? []), { severity: problem.severity, message: problem.messageVi }])
  }
  return found
}

/** Rows as tab-separated text with the header line, for pasting into Excel or Google Sheets. */
export function sheetText(headers: readonly string[], rows: readonly { cells: readonly (string | null)[] }[]): string {
  const clean = (value: string | null) => (value ?? '').replace(/[\t\r\n]+/g, ' ')
  return [headers, ...rows.map((row) => row.cells)].map((cells) => cells.map(clean).join('\t')).join('\n')
}
