import { describe, expect, it } from 'vitest'
import { utils, write } from 'xlsx'
import { contractSheet, ownerSpans, problemsByCell, readClientListFile, readContractFile, readProductFile } from '../src/lib/contractFile'
import { programmeRows } from '../src/lib/clientCare'
import { readWorkbook } from '../src/lib/spreadsheet'
import type { ClientPolicy } from '../src/lib/types'

const HEADERS = ['Số HĐBH', 'Mã Khách Hàng', 'Bên mua BH', 'NĐBH chính', 'Điện thoại di động', 'STT SP', 'Loại sản phẩm', 'Tên sản phẩm', 'Người được BH của sản phẩm', 'Số tiền bảo hiểm', 'Phí định kỳ/cơ bản định kỳ', 'Tình trạng sản phẩm']
type Row = (string | number | null)[]
const ROWS: Row[] = [
  [8305501, 1894715, 'KHÁCH MỘT', 'Khách Một', null, 1, 'BẢO HIỂM CHÍNH', 'Liên kết đơn vị', null, 1200000000, 12000000, 'Đang hiệu lực'],
  [8305501, 1894715, 'KHÁCH MỘT', 'Khách Một', null, 2, 'BẢO HIỂM BỔ SUNG', 'Hỗ Trợ Viện Phí', null, 'Chi tiết theo điều khoản Hợp đồng', 1600000, 'Hết hiệu lực'],
  [1777122, 3176026, 'KHÁCH HAI', 'Con Khách Hai', 912345678, 1, 'BẢO HIỂM CHÍNH', 'An Lộc', 'Con Khách Hai', 500000000, 3909000, 'Đang hiệu lực'],
]
/** As the insurer writes it: an empty merged title row, the headers on row 2. */
const book = (headers: Row = HEADERS, name = 'Sheet1') => {
  const sheet = utils.aoa_to_sheet([[' '], headers, ...ROWS])
  const workbook = utils.book_new()
  utils.book_append_sheet(workbook, sheet, name)
  return readWorkbook(write(workbook, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer)
}

describe('The insurer’s product file (decided 07/12/2026)', () => {
  it('is told apart from the policy list, whose policy number and client code it repeats', () => {
    expect(readContractFile(book())).toBeNull()
    expect(readClientListFile(book())).toBeNull()
    expect(readProductFile(book())).toMatchObject({ kind: 'products', products: 3, policies: 2, clients: 2 })
    // A Success workbook goes in as it is
    expect(readProductFile(book(HEADERS, '04_Policy_Products'))).toBeNull()
  })

  it('goes in as 04_Policy_Products, codes with their leading zeros, at the file’s own rows', () => {
    const [sheet] = readProductFile(book())!.sheets
    expect(sheet.name).toBe('04_Policy_Products')
    const value = (row: number) => Object.fromEntries(sheet.headers.map((name, index) => [name, sheet.rows[row].cells[index]]))
    expect(sheet.rows.map((row) => row.r)).toEqual([3, 4, 5])
    expect(value(0)).toMatchObject({ 'Số HĐBH': '008305501', 'Mã Khách Hàng': '0001894715', 'STT SP': 1, 'Số tiền bảo hiểm': 1200000000, 'Điện thoại di động': null })
    expect(value(1)).toMatchObject({ 'Số tiền bảo hiểm': 'Chi tiết theo điều khoản Hợp đồng', 'Tình trạng': 'Hết hiệu lực' })
  })

  it('reads the longer names of the columns too', () => {
    const longer = ['Số HĐBH', 'Mã khách hàng', 'Bên mua Bảo hiểm', 'Người được bảo hiểm chính', 'Số điện thoại', 'Số thứ tự Sản phẩm', 'Loại sản phẩm', 'Tên Sản Phẩm', 'Người được BH của Sản Phẩm', 'Số tiền bảo hiểm', 'Phí định kỳ/Cơ bản định kỳ', 'Tình trạng sản phẩm']
    expect(readProductFile(book(longer))!.sheets[0].rows).toEqual(readProductFile(book())!.sheets[0].rows)
  })

  it('shows as a spreadsheet by policy, with problems on its cells', () => {
    const sheet = contractSheet(book())!
    expect(sheet.kind).toBe('products')
    expect(ownerSpans(sheet.rows)).toEqual([2, 0, 1])
    expect(sheet.ownerColumns).toEqual([0, 1, 2, 3, 4])
    const marks = problemsByCell([{ sheet: '04_Policy_Products', row: 4, column: 'STT SP', severity: 'error', messageVi: 'Trùng' }], sheet.headers)
    expect([...marks.keys()]).toEqual(['4:5'])
  })
})

it('a product that ended on a policy in force is not shown as in force', () => {
  const line = { productCode: null, productName: 'Hỗ Trợ Viện Phí', catalogueName: null, lineNo: 2, productType: 'BẢO HIỂM BỔ SUNG', status: 'Hết hiệu lực', active: false } as ClientPolicy['products'][number]
  const [row] = programmeRows([{ policyNo: '008305501', active: true, status: 'Đang hiệu lực', products: [line] } as ClientPolicy])
  expect(row).toMatchObject({ hasDetail: true, name: 'Hỗ Trợ Viện Phí', status: 'Hết hiệu lực', active: false, lineNo: 2 })
})
