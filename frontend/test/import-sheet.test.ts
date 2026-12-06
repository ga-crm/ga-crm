import { describe, expect, it } from 'vitest'
import { contractSheet, ownerSpans, policyCounts, problemsByCell, sheetText } from '../src/lib/contractFile'
import type { RawSheet } from '../src/lib/spreadsheet'

const HEADERS = ['STT', 'Số HĐBH', 'Bên mua BH', 'NĐBH chính', 'Tình trạng', 'Mã Khách Hàng', 'Điện thoại di động', 'Ngày Sinh']

/** A contract file: the title block, the header on row 6, policies under it, a total line at the end. */
const file: RawSheet[] = [
  {
    name: 'Danh sách',
    hidden: false,
    rows: [
      { r: 1, cells: ['DANH SÁCH HỢP ĐỒNG CÒN HIỆU LỰC CÁ NHÂN'] },
      { r: 2, cells: ['Ngày báo cáo: 04/12/2026'] },
      { r: 3, cells: ['FC: 00100004 - Nguyễn Văn A'] },
      { r: 4, cells: ['Tổng số sản phẩm: 5'] },
      { r: 6, cells: HEADERS },
      { r: 7, cells: [1, '000000101', 'PHẠM GIA HUY', 'Phạm Gia Huy', 'Đang hiệu lực', '0012345678', '0901000001', '14/03/1984'] },
      { r: 8, cells: [2, '000000201', 'LÊ THỊ MAI', 'Lê Thị Mai', 'Đang hiệu lực', '0012345679', null, null] },
      { r: 9, cells: [3, '000000102', 'PHẠM GIA HUY', 'Phạm Gia Bảo', 'Đang hiệu lực', '0012345678', '0901000001', '14/03/1984'] },
      { r: 10, cells: [4, '000000301', 'KHÁCH CHƯA CÓ MÃ', 'Khách Chưa Có Mã', 'Đang hiệu lực', null, null, '01/01/1990'] },
      { r: 11, cells: [5, '000000302', 'Khách chưa có mã', 'Con', 'Đang hiệu lực', null, null, '01/01/1990'] },
      { r: 12, cells: ['Tổng cộng', null, null, null, null, null, null, null] },
    ],
  },
]

/** Decided 06/12/2026: the client file as a spreadsheet before it is imported. */
describe('contract file as a spreadsheet', () => {
  it('reads the header under the title block, the report date and the FC, and keeps policy rows only', () => {
    const sheet = contractSheet(file)!
    expect(sheet).toMatchObject({ reportDate: '2026-12-04', agentCode: '00100004', agentName: 'Nguyễn Văn A', headers: HEADERS })
    expect(sheet.rows.map((row) => row.r)).toEqual([7, 9, 8, 10, 11])
    // Leading zeros of a policy number and a client code stay
    expect(sheet.rows[0].cells.slice(1, 2)).toEqual(['000000101'])
    expect(sheet.rows[0].cells[5]).toBe('0012345678')
  })

  it('brings an owner’s policies together, owners in the order they first appear; without a code, by name and date of birth', () => {
    const sheet = contractSheet(file)!
    const noCode = 'name:khách chưa có mã|01/01/1990'
    expect(sheet.rows.map((row) => row.owner)).toEqual(['0012345678', '0012345678', '0012345679', noCode, noCode])
    expect(ownerSpans(sheet.rows)).toEqual([2, 0, 1, 2, 0])
    expect(Object.fromEntries(policyCounts(sheet.rows))).toEqual({ '0012345678': 2, '0012345679': 1, [noCode]: 2 })
    // Another date of birth is another person, and a row with no name stands alone
    const other = contractSheet([{ ...file[0], rows: [file[0].rows[4], { r: 7, cells: [1, '000000401', 'An', null, null, null, null, '02/02/1990'] }, { r: 8, cells: [2, '000000402', 'An', null, null, null, null, '03/03/1991'] }, { r: 9, cells: [3, '000000403', null, null, null, null, null, null] }] }])!
    expect(other.rows.map((row) => row.owner)).toEqual(['name:an|02/02/1990', 'name:an|03/03/1991', 'row:9'])
    // The owner's own columns are merged across their policies; the policy's are not
    expect(sheet.ownerColumns.map((index) => sheet.headers[index])).toEqual(['Bên mua BH', 'Mã Khách Hàng', 'Điện thoại di động', 'Ngày Sinh'])
  })

  it('spans follow the rows that are left after a filter', () => {
    const sheet = contractSheet(file)!
    expect(ownerSpans(sheet.rows.filter((row) => row.r !== 7))).toEqual([1, 1, 2, 0])
  })

  it('puts the errors of "Kiểm tra file" back on the file’s cells', () => {
    const { headers } = contractSheet(file)!
    const found = problemsByCell(
      [
        { sheet: '03_Policies', row: 9, column: 'Tình trạng', severity: 'error', messageVi: 'Thiếu tình trạng' },
        { sheet: '03_Policies', row: 7, column: 'Mã KH BMBH', severity: 'error', messageVi: 'Mã khách sai' },
        { sheet: '02_Clients', row: 7, column: 'Bên Mua BH', severity: 'warning', messageVi: 'Tên khác file trước' },
        { sheet: '03_Policies', row: 8, column: 'Mã đại lý', severity: 'error', messageVi: 'FC không có trong cây' },
        { sheet: '02_Clients', row: 10, column: null, severity: 'skipped', messageVi: 'Bỏ qua' },
      ],
      headers,
    )
    expect(found.get('9:4')).toEqual([{ severity: 'error', message: 'Thiếu tình trạng' }])
    expect(found.get('7:5')).toEqual([{ severity: 'error', message: 'Mã khách sai' }])
    expect(found.get('7:2')).toEqual([{ severity: 'warning', message: 'Tên khác file trước' }])
    // The file's FC has no column: the whole row carries it
    expect(found.get('8:-1')?.[0].message).toBe('FC không có trong cây')
    expect(found.get('10:-1')?.[0].severity).toBe('skipped')
  })

  it('copies as tab-separated text with the header, keeping leading zeros and flattening line breaks', () => {
    const copied = sheetText(['Số HĐBH', 'Ghi chú'], [{ cells: ['000000101', 'dòng 1\ndòng 2\tcó tab'] }, { cells: ['000000102', null] }])
    expect(copied).toBe('Số HĐBH\tGhi chú\n000000101\tdòng 1 dòng 2 có tab\n000000102\t')
  })

  it('finds no contract file in a workbook without its header', () => {
    expect(contractSheet([{ name: '02_Clients', hidden: false, rows: [{ r: 1, cells: ['Mã Khách Hàng', 'Bên Mua BH'] }] }])).toBeNull()
  })
})

/** Decided 06/12/2026: people see what a sheet holds, never the insurer's sheet code. */
describe('sheet names on screen', () => {
  it('names the known sheets by what they hold, in any case, and keeps a sheet of the person’s own file as it is', async () => {
    const { sheetLabel } = await import('../src/lib/importLabels')
    expect(sheetLabel('02_Clients')).toBe('Khách hàng (bên mua)')
    expect(sheetLabel(' 03_POLICIES ')).toBe('Hợp đồng')
    expect(sheetLabel('05_Applications')).toBe('Hồ sơ yêu cầu bảo hiểm')
    expect(sheetLabel('Chia Lead T11')).toBe('Chia Lead T11')
    for (const name of ['01_Agents', '04_Policy_Products', '06_Production_Monthly', '07_Activities', '13_Leads'])
      expect(sheetLabel(name)).not.toBe(name)
  })
})
