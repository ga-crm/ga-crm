import { describe, expect, it } from 'vitest'
import { utils, write } from 'xlsx'
import type { CellObject } from 'xlsx'
import { CONTRACT_FILE_HEADERS, contractSheet, readClientListFile, readContractFile } from '../src/lib/contractFile'
import { readWorkbook } from '../src/lib/spreadsheet'

const date = (serial: number): CellObject => ({ t: 'n', v: serial, z: 'dd/mm/yyyy' })

/** A file laid out like the insurer's report: four lines, a blank row, the header on row 6. */
function contractWorkbook(rows: (string | number | CellObject | null)[][], headers: readonly string[] = CONTRACT_FILE_HEADERS): ArrayBuffer {
  const sheet = utils.aoa_to_sheet([
    ['DANH SÁCH HỢP ĐỒNG CÒN HIỆU LỰC CÁ NHÂN'],
    ['Ngày báo cáo: 01/12/2026'],
    ['FC: 1158809 - Nguyễn Văn FC'],
    ['Tổng số sản phẩm: 3'],
    [],
    // The file's headers carry odd spacing
    headers.map((name) => (name.startsWith('Tỉnh/ Thành') ? `${name} ` : name)),
    ...rows,
  ])
  const book = utils.book_new()
  utils.book_append_sheet(book, sheet, 'Sheet1')
  return write(book, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer
}

/** One policy row: the policy part, then the owner's part (empty where not given). */
const row = (no: number, policyNo: number | string, clientCode: string | null, owner: string, extra: Partial<Record<string, string>> = {}, headers: readonly string[] = CONTRACT_FILE_HEADERS) =>
  headers.map((name) => {
    if (name === 'STT') return no
    if (name === 'Số HĐBH') return policyNo
    if (name === 'Bên mua BH') return owner
    if (name === 'Người được BH chính' || name === 'NĐBH chính') return owner
    if (name === 'Tình Trạng' || name === 'Tình trạng') return 'Đang hiệu lực'
    if (name === 'Ngày hiệu lực') return date(46294)
    if (name === 'Ngày đáo hạn') return date(71862)
    if (name === 'Tỉ lệ chia') return '1%'
    if (name === 'Định kỳ đóng phí') return 'Năm          '
    if (name === 'Phí định kỳ/cơ bản định kỳ') return 22252000
    if (name === 'Mã khách hàng' || name === 'Mã Khách Hàng') return clientCode
    return extra[name] ?? null
  })

describe('The client file "DANH SÁCH HỢP ĐỒNG CÒN HIỆU LỰC CÁ NHÂN" (decided 03/12/2026; 30 columns since 10/12/2026)', () => {
  it('has the 30 columns of the owner\'s file, without "Tuổi"', () => {
    expect(CONTRACT_FILE_HEADERS).toHaveLength(30)
    expect(CONTRACT_FILE_HEADERS.slice(0, 3)).toEqual(['STT', 'Số HĐBH', 'Bên mua BH'])
    expect(CONTRACT_FILE_HEADERS.at(-1)).toBe('Nợ APL(Vay đóng phí + Lãi)')
    expect(CONTRACT_FILE_HEADERS).not.toContain('Tuổi')
  })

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
      'NĐBH chính': 'Khách Một',
      'Tình trạng': 'Đang hiệu lực',
    })
    // A text policy number keeps its leading zeros (DATA-1)
    expect(policies.rows[1].cells[0]).toBe('000000123')
  })

  it('gives a 02_Clients row once per client code, from its first policy; a blank cell stays blank', () => {
    const file = readContractFile(
      readWorkbook(
        contractWorkbook([
          row(1, 8305501, '0000000011', 'Khách Một', {
            'Điện thoại di động': '0912000111',
            'Tỉnh/ Thành phố': 'Hà Nội',
            'Nhóm Khách Hàng': 'Vàng',
            'Tổng HĐ còn hiệu lực': '2',
            Email: 'mot@example.com',
            'Thời gian đăng nhập D-Connect gần nhất': '06/10/2026 16:16',
            'Đăng ký eKYC': 'Có',
            'Thời gian đăng ký eKYC': '23/9/26 08:11',
            'Lịch sử chăm sóc': 'Gọi buổi tối',
          }),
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
      'Tỉnh/ Thành phố': 'Hà Nội',
      'Nhóm Khách Hàng': 'Vàng',
      'Tổng HĐ còn hiệu lực': '2',
      'Điện thoại di động': '0912000111',
      Email: 'mot@example.com',
      'Thời gian đăng nhập D-Connect gần nhất': '06/10/2026 16:16',
      'Đăng ký eKYC': 'Có',
      'Thời gian đăng ký eKYC': '23/9/26 08:11',
      // Decided 10/12/2026: "Lịch sử chăm sóc" is the care note
      'thông tin chăm sóc': 'Gọi buổi tối',
      // Left blank in the file: never cleared
      'Địa Chỉ': null,
    })
    // "Tuổi" follows the birth date, so it is not imported
    expect(clients.headers).not.toContain('Tuổi')
    // The policy without a client code still goes to 03_Policies, where the server reports it
    expect(file.sheets.find((sheet) => sheet.name === '03_Policies')!.rows).toHaveLength(3)
  })

  it('still reads the 24-column layout of 07/12/2026', () => {
    const OLD = ['STT', 'Số HĐBH', 'Mã khách hàng', 'Bên mua BH', 'Tỉnh/ Thành Phố', 'Người được BH chính', 'Tình Trạng', 'Ngày hiệu lực', 'Ngày đáo hạn', 'Tỉ lệ chia', 'Định kỳ đóng phí', 'Phí dự tính định kỳ', 'Phí định kỳ/cơ bản định kỳ', 'Phí cơ bản các kỳ trước chưa đóng', 'Nợ APL(Vay đóng phí + Lãi)', 'Đã có người thụ hưởng', 'Nhóm khách hàng', 'Tuổi', 'Ngày sinh', 'SĐT', 'Tình Trạng Hôn Nhân', 'Sử dụng D-Connect', 'Đăng ký eKYC', 'Thời gian đăng ký eKYC']
    const file = readContractFile(readWorkbook(contractWorkbook([row(1, 8305501, '0000000011', 'Khách Một', { SĐT: '0912000111', 'Tỉnh/ Thành Phố': 'Hà Nội', 'Nhóm khách hàng': 'Vàng', 'Ngày sinh': '12/05/1985', Tuổi: '41', 'Nợ APL(Vay đóng phí + Lãi)': '1000' }, OLD)], OLD)))!
    const clients = file.sheets.find((sheet) => sheet.name === '02_Clients')!
    expect(Object.fromEntries(clients.headers.map((name, index) => [name, clients.rows[0].cells[index]]))).toMatchObject({
      'Mã Khách Hàng': '0000000011',
      'Tỉnh/ Thành phố': 'Hà Nội',
      'Nhóm Khách Hàng': 'Vàng',
      'Ngày Sinh': '12/05/1985',
      'Điện thoại di động': '0912000111',
      Email: null,
      'thông tin chăm sóc': null,
    })
    const policies = file.sheets.find((sheet) => sheet.name === '03_Policies')!
    const policy = Object.fromEntries(policies.headers.map((name, index) => [name, policies.rows[0].cells[index]]))
    expect(policy).toMatchObject({ 'NĐBH chính': 'Khách Một', 'Tình trạng': 'Đang hiệu lực', 'Mã KH BMBH': '0000000011', 'Nợ APL(Vay đóng phí + Lãi)': '1000' })
  })

  it('still reads the 28-column layout of 03/12/2026', () => {
    const OLD = ['STT', 'Số HĐBH', 'Bên mua BH', 'NĐBH chính', 'Tình trạng', 'Mã Khách Hàng', 'Điện thoại di động', 'Ngày Sinh', 'Địa Chỉ', 'thông tin chăm sóc']
    const file = readContractFile(readWorkbook(contractWorkbook([row(1, 8305501, '0000000011', 'Khách Một', { 'Điện thoại di động': '0912000111', 'Ngày Sinh': '12/05/1985', 'Địa Chỉ': 'Hà Nội', 'thông tin chăm sóc': 'Gọi tối' }, OLD)], OLD)))!
    const clients = file.sheets.find((sheet) => sheet.name === '02_Clients')!
    expect(Object.fromEntries(clients.headers.map((name, index) => [name, clients.rows[0].cells[index]]))).toMatchObject({
      'Mã Khách Hàng': '0000000011',
      'Điện thoại di động': '0912000111',
      'Ngày Sinh': '12/05/1985',
      'Địa Chỉ': 'Hà Nội',
      'thông tin chăm sóc': 'Gọi tối',
    })
    const policies = file.sheets.find((sheet) => sheet.name === '03_Policies')!
    expect(policies.rows[0].cells[policies.headers.indexOf('NĐBH chính')]).toBe('Khách Một')
  })

  it('is not a contract file without "Số HĐBH" and "Mã Khách Hàng" in the first rows', () => {
    const book = utils.book_new()
    utils.book_append_sheet(book, utils.aoa_to_sheet([['Mã Khách Hàng', 'Bên Mua BH'], ['0000000011', 'Khách']]), '02_Clients')
    expect(readContractFile(readWorkbook(write(book, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer))).toBeNull()
  })
})

/** Decided 07/12/2026: the insurer's "Danh sách khách hàng", laid out as Success writes it. */
describe('The client list "Danh sách khách hàng"', () => {
  const HEADERS = ['STT', 'Mã Khách Hàng', 'Bên Mua BH', 'Phường/ Xã 1', 'Tỉnh/ Thành phố 1', 'Phường/ Xã 2', 'Tỉnh/ Thành phố 2', 'Biệt danh', 'Nhóm Khách Hàng', 'Tổng HĐ còn hiệu lực', 'Tổng HĐ mất hiệu lực', 'Ngày Sinh', 'Điểm Thưởng', 'Tình Trạng Hôn Nhân', 'Sử dụng D-Connect', 'Thời gian đăng nhập D-Connect gần nhất', 'Đã cập nhật Căn cước', 'Đăng ký eKYC', 'Thời gian đăng ký eKYC']
  const book = () => {
    const sheet = utils.aoa_to_sheet([
      ['DANH SÁCH KHÁCH HÀNG'],
      HEADERS,
      [1, '0000003018', 'Khách Một', 'Phường Nha Trang', 'Tỉnh Khánh Hòa', null, null, null, 'Thân thiết', 1, 0, null, 0.7, 'Góa', 'Có', '06/10/2026 16:16', 'Có', 'Có', '23/09/2026 08:11'],
      [2, '0000290742', 'Khách Hai', null, null, 'Phường Phú Diễn', 'TP. Hà Nội', 'Biệt danh', 'Bạc', 2, 1, null, 50, 'Độc thân', 'Chưa', null, 'Chưa', 'Chưa', null],
      [3, '0000003018', 'Khách Một Lặp', null, null, null, null, null, 'Vàng', 1, 0, null, 0, 'Đã kết hôn', 'Có', null, 'Có', 'Có', null],
    ])
    const workbook = utils.book_new()
    utils.book_append_sheet(workbook, sheet, 'Sheet1')
    return readWorkbook(write(workbook, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer)
  }

  it('is a client list, not a policy list: one 02_Clients row per code, the first one', () => {
    const sheets = book()
    expect(readContractFile(sheets)).toBeNull()
    const file = readClientListFile(sheets)!
    expect(file).toMatchObject({ kind: 'clients', clients: 2, policies: 0 })
    expect(file.sheets.map((sheet) => sheet.name)).toEqual(['02_Clients'])
    const [clients] = file.sheets
    const value = (row: number) => Object.fromEntries(clients.headers.map((name, index) => [name, clients.rows[row].cells[index]]))
    expect(value(0)).toMatchObject({
      'Mã Khách Hàng': '0000003018',
      'Bên Mua BH': 'Khách Một',
      'Tỉnh/ Thành phố': 'Tỉnh Khánh Hòa',
      'Nhóm Khách Hàng': 'Thân thiết',
      'Tổng HĐ còn hiệu lực': 1,
      'Tình Trạng Hôn Nhân': 'Góa',
      'Thời gian đăng ký eKYC': '23/09/2026 08:11',
      // A blank cell stays blank
      'Ngày Sinh': null,
    })
    // The second address gives the province when the first has none
    expect(value(1)['Tỉnh/ Thành phố']).toBe('TP. Hà Nội')
    // Not kept: the commune, the nickname, the loyalty points
    expect(clients.headers).not.toContain('Điểm Thưởng')
    expect(clients.headers).not.toContain('Biệt danh')
  })

  it('shows as a spreadsheet, a client per row', () => {
    const sheet = contractSheet(book())!
    expect(sheet.kind).toBe('clients')
    expect(sheet.rows).toHaveLength(3)
  })

  it('a Success workbook of sheets 02-05 is never read as a client list', () => {
    const workbook = utils.book_new()
    utils.book_append_sheet(workbook, utils.aoa_to_sheet([['Mã Khách Hàng', 'Bên Mua BH'], ['0000000011', 'Khách']]), '02_Clients')
    const sheets = readWorkbook(write(workbook, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer)
    expect(readClientListFile(sheets)).toBeNull()
    expect(contractSheet(sheets)).toBeNull()
  })

  it('a policy list is never read as a client list', () => {
    const policies = readWorkbook(contractWorkbook([row(1, 8305501, '0000000011', 'Khách Một')]))
    expect(readClientListFile(policies)).toBeNull()
    expect(contractSheet(policies)?.kind).toBe('contracts')
  })
})

