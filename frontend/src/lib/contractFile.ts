import type { Cell, ParsedRow, ParsedSheet, RawSheet } from './spreadsheet'

/**
 * Decided 03/12/2026 (owner): the insurer's "DANH SÁCH HỢP ĐỒNG CÒN HIỆU LỰC CÁ NHÂN" is the client
 * file of the CRM. One sheet: a title, "Ngày báo cáo: dd/mm/yyyy", "FC: <code> - <name>" and
 * "Tổng số sản phẩm: N" above the header row, then a policy per row, its policy owner's details on
 * the same row. Its 28 headers, as the file writes them; the export writes the same ones.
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
  'Điện Thoại Nhà',
  'Địa Chỉ',
  'Sử dụng D-Connect',
  'Thời gian đăng nhập D-Connect gần nhất',
  'Đăng ký eKYC',
  'Thời gian đăng ký eKYC',
  'thông tin chăm sóc',
] as const

/**
 * The file's columns as the Success import's sheets name them: the policy part goes to 03_Policies
 * (the owner's client code as "Mã KH BMBH", the FC of the file as "Mã đại lý"), the owner's part to
 * 02_Clients, once per client.
 */
const POLICY_COLUMNS: readonly [string, string][] = [
  ['Số HĐBH', 'Số HĐBH'],
  ['Mã KH BMBH', 'Mã Khách Hàng'],
  ['Bên mua BH', 'Bên mua BH'],
  ['NĐBH chính', 'NĐBH chính'],
  ['Tình trạng', 'Tình trạng'],
  ['Ngày hiệu lực', 'Ngày hiệu lực'],
  ['Ngày đáo hạn', 'Ngày đáo hạn'],
  ['Tỉ lệ chia', 'Tỉ lệ chia'],
  ['Định kỳ đóng phí', 'Định kỳ đóng phí'],
  ['Phí dự tính định kỳ', 'Phí dự tính định kỳ'],
  ['Phí định kỳ/cơ bản định kỳ', 'Phí định kỳ/cơ bản định kỳ'],
  ['Đã có người thụ hưởng', 'Đã có người thụ hưởng'],
]
const CLIENT_COLUMNS: readonly [string, string][] = [
  ['Mã Khách Hàng', 'Mã Khách Hàng'],
  ['Bên Mua BH', 'Bên mua BH'],
  ['Điện thoại di động', 'Điện thoại di động'],
  ['Nhóm Khách Hàng', 'Nhóm Khách Hàng'],
  ['Tổng HĐ còn hiệu lực', 'Tổng HĐ còn hiệu lực'],
  ['Tổng HĐ mất hiệu lực', 'Tổng HĐ mất hiệu lực'],
  ['Ngày Sinh', 'Ngày Sinh'],
  ['Giới Tính', 'Giới Tính'],
  ['Tình Trạng Hôn Nhân', 'Tình Trạng Hôn Nhân'],
  ['Email', 'Email'],
  ['Điện Thoại Nhà', 'Điện Thoại Nhà'],
  ['Địa Chỉ', 'Địa Chỉ'],
  ['Sử dụng D-Connect', 'Sử dụng D-Connect'],
  ['Thời gian đăng nhập D-Connect gần nhất', 'Thời gian đăng nhập D-Connect gần nhất'],
  ['Đăng ký eKYC', 'Đăng ký eKYC'],
  ['Thời gian đăng ký eKYC', 'Thời gian đăng ký eKYC'],
  ['thông tin chăm sóc', 'thông tin chăm sóc'],
]

export interface ContractFile {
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

/** The row of a sheet that heads a contract file: it names the policy number and the client code. */
function headerRowOf(sheet: RawSheet): number {
  return sheet.rows.slice(0, HEADER_SEARCH_ROWS).findIndex((row) => {
    const names = row.cells.map(normal)
    return names.includes('số hđbh') && names.includes('mã khách hàng')
  })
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
export function readContractFile(sheets: readonly RawSheet[]): ContractFile | null {
  for (const sheet of sheets) {
    const at = headerRowOf(sheet)
    if (at < 0) continue
    const header = sheet.rows[at].cells.map(normal)
    const column = (name: string) => header.indexOf(normal(name))
    const cell = (row: ParsedRow, name: string): Cell => {
      const index = column(name)
      return index < 0 ? null : (row.cells[index] ?? null)
    }
    const info = preamble(sheet.rows.slice(0, at))
    // A data row names a policy; totals or notes under the table do not
    const data = sheet.rows.slice(at + 1).filter((row) => cell(row, 'Số HĐBH') !== null)
    const policyRows = data.map((row) => ({
      r: row.r,
      cells: [...POLICY_COLUMNS.map(([, source]) => cell(row, source)), info.agentCode],
    }))
    const seen = new Set<string>()
    const clientRows: ParsedRow[] = []
    for (const row of data) {
      const code = cell(row, 'Mã Khách Hàng')
      if (code === null || seen.has(String(code))) continue
      seen.add(String(code))
      clientRows.push({ r: row.r, cells: CLIENT_COLUMNS.map(([, source]) => cell(row, source)) })
    }
    return {
      ...info,
      policies: data.length,
      sheets: [
        { name: '02_Clients', headers: CLIENT_COLUMNS.map(([target]) => target), rows: clientRows },
        { name: '03_Policies', headers: [...POLICY_COLUMNS.map(([target]) => target), 'Mã đại lý'], rows: policyRows },
      ],
    }
  }
  return null
}
