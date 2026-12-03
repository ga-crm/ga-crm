import { describe, expect, it } from 'vitest'
import { utils, write } from 'xlsx'
import type { CellObject } from 'xlsx'
import { CONTRACT_FILE_HEADERS, readContractFile } from '../src/lib/contractFile'
import { readWorkbook } from '../src/lib/spreadsheet'

const date = (serial: number): CellObject => ({ t: 'n', v: serial, z: 'dd/mm/yyyy' })

/** A file laid out like the insurer's report: four lines, a blank row, the header on row 6. */
function contractWorkbook(rows: (string | number | CellObject | null)[][]): ArrayBuffer {
  const sheet = utils.aoa_to_sheet([
    ['DANH SÁCH HỢP ĐỒNG CÒN HIỆU LỰC CÁ NHÂN'],
    ['Ngày báo cáo: 01/12/2026'],
    ['FC: 1158809 - Nguyễn Văn FC'],
    ['Tổng số sản phẩm: 3'],
    [],
    // The file's headers carry odd spacing
    CONTRACT_FILE_HEADERS.map((name) => (name === 'Địa Chỉ' ? 'Địa Chỉ ' : name)),
    ...rows,
  ])
  const book = utils.book_new()
  utils.book_append_sheet(book, sheet, 'Sheet1')
  return write(book, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer
}

/** One policy row: the policy part, then the owner's part (empty where not given). */
const row = (no: number, policyNo: number | string, clientCode: string | null, owner: string, extra: Partial<Record<string, string>> = {}) =>
  CONTRACT_FILE_HEADERS.map((name) => {
    if (name === 'STT') return no
    if (name === 'Số HĐBH') return policyNo
    if (name === 'Bên mua BH') return owner
    if (name === 'NĐBH chính') return owner
    if (name === 'Tình trạng') return 'Đang hiệu lực'
    if (name === 'Ngày hiệu lực') return date(46294)
    if (name === 'Ngày đáo hạn') return date(71862)
    if (name === 'Tỉ lệ chia') return '1%'
    if (name === 'Định kỳ đóng phí') return 'Năm          '
    if (name === 'Phí định kỳ/cơ bản định kỳ') return 22252000
    if (name === 'Mã Khách Hàng') return clientCode
    return extra[name] ?? null
  })

describe('The client file "DANH SÁCH HỢP ĐỒNG CÒN HIỆU LỰC CÁ NHÂN" (decided 03/12/2026)', () => {
  it('reads the report date, the FC and the stated count from the lines above the header', () => {
    const file = readContractFile(readWorkbook(contractWorkbook([row(1, 8305501, '0000000011', 'Khách Một')])))
    expect(file).toMatchObject({ reportDate: '2026-12-01', agentCode: '1158809', agentName: 'Nguyễn Văn FC', stated: 3, policies: 1 })
  })

  it('gives a 03_Policies row per policy, with the FC of the file, and keeps the Excel row numbers', () => {
    const file = readContractFile(
      readWorkbook(contractWorkbook([row(1, 8305501, '0000000011', 'Khách Một'), row(2, '000000123', '0000000011', 'Khách Một'), row(3, 9000001, '0000000022', 'Khách Hai')])),
    )!
    const policies = file.sheets.find((sheet) => sheet.name === '03_Policies')!
    expect(policies.headers.at(-1)).toBe('Mã đại lý')
    expect(policies.rows.map((item) => item.r)).toEqual([7, 8, 9])
    const first = Object.fromEntries(policies.headers.map((name, index) => [name, policies.rows[0].cells[index]]))
    expect(first).toMatchObject({
      'Số HĐBH': 8305501,
      'Mã KH BMBH': '0000000011',
      'Mã đại lý': '1158809',
      'Ngày hiệu lực': '29/09/2026',
      'Tỉ lệ chia': '1%',
      // The parser trims the trailing spaces the insurer writes
      'Định kỳ đóng phí': 'Năm',
      'Phí định kỳ/cơ bản định kỳ': 22252000,
    })
    // A text policy number keeps its leading zeros (DATA-1)
    expect(policies.rows[1].cells[0]).toBe('000000123')
  })

  it('gives a 02_Clients row once per client code, from its first policy, with its contact data', () => {
    const file = readContractFile(
      readWorkbook(
        contractWorkbook([
          row(1, 8305501, '0000000011', 'Khách Một', { 'Điện thoại di động': '0912000111', 'Địa Chỉ': 'Hà Nội', 'thông tin chăm sóc': 'Gọi tối' }),
          row(2, 8305502, '0000000011', 'Khách Một'),
          row(3, 8305503, null, 'Khách Không Mã'),
        ]),
      ),
    )!
    const clients = file.sheets.find((sheet) => sheet.name === '02_Clients')!
    expect(clients.rows).toHaveLength(1)
    const values = Object.fromEntries(clients.headers.map((name, index) => [name, clients.rows[0].cells[index]]))
    expect(values).toMatchObject({
      'Mã Khách Hàng': '0000000011',
      'Bên Mua BH': 'Khách Một',
      'Điện thoại di động': '0912000111',
      'Địa Chỉ': 'Hà Nội',
      'thông tin chăm sóc': 'Gọi tối',
    })
    // The policy without a client code still goes to 03_Policies, where the server reports it
    expect(file.sheets.find((sheet) => sheet.name === '03_Policies')!.rows).toHaveLength(3)
  })

  it('is not a contract file without "Số HĐBH" and "Mã Khách Hàng" in the first rows', () => {
    const book = utils.book_new()
    utils.book_append_sheet(book, utils.aoa_to_sheet([['Mã Khách Hàng', 'Bên Mua BH'], ['0000000011', 'Khách']]), '02_Clients')
    expect(readContractFile(readWorkbook(write(book, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer))).toBeNull()
  })
})
