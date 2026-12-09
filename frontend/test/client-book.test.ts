import { describe, expect, it } from 'vitest'
import { bookSheets, readClientBookLines } from '../src/lib/clientBookFile'
import type { Cell, RawSheet } from '../src/lib/spreadsheet'

const sheet = (name: string, rows: Cell[][]): RawSheet => ({ name, hidden: false, rows: rows.map((cells, index) => ({ r: index + 1, cells })), merges: [] })
const LINES = sheet('Sản phẩm', [
  ['Số HĐBH', 'Mã Khách Hàng', 'STT SP', 'Loại sản phẩm', 'Mã sản phẩm', 'Tên sản phẩm', 'Người được BH của sản phẩm', 'Số tiền bảo hiểm', 'Phí định kỳ/cơ bản định kỳ', 'Tình trạng sản phẩm'],
  [3232524, 12345, 1, 'BẢO HIỂM CHÍNH', 'BHC-A', 'An Thịnh', null, 500000000, 5000000, 'Đang hiệu lực'],
  [3232524, 12345, 2, null, 'BS-NEW', null, 'Con', 'Chi tiết theo điều khoản Hợp đồng', 800000, 'Đang hiệu lực'],
  [3232524, 12345, 3, 'BẢO HIỂM BỔ SUNG', 'BS-ODD', 'Lạ', null, null, 100000, 'Đang hiệu lực'],
  [3232524, 12345, 4, 'BẢO HIỂM BỔ SUNG', null, 'Không Mã', null, null, 100000, 'Đang hiệu lực'],
])
const TYPES = sheet('Loại sản phẩm', [
  ['Mã sản phẩm', 'Loại sản phẩm', 'Tên sản phẩm', 'Mã sản phẩm gốc'],
  ['BHC-A', 'BẢO HIỂM CHÍNH', 'An Thịnh', null],
  ['BS-NEW', 'BẢO HIỂM BỔ SUNG', 'Bổ Trợ Mới', 'BS-OLD'],
])

describe('the three-sheet client file (decided 09/12/2026, confirmed 10/12/2026)', () => {
  it('joins each product line to "Loại sản phẩm" by "Mã sản phẩm"; a code the sheet lacks still goes in', () => {
    const book = readClientBookLines([LINES, TYPES])!
    expect(book).toMatchObject({ products: 4, policies: 1, catalogueCodes: 2, missingCodes: ['BS-ODD'], uncoded: 1 })
    const [sent] = book.sheets
    const column = (name: string) => sent.rows.map((row) => row.cells[sent.headers.indexOf(name)])
    expect(column('Số HĐBH')).toEqual(Array(4).fill('003232524'))
    expect(column('product_code')).toEqual(['BHC-A', 'BS-NEW', 'BS-ODD', null])
    // A blank name or type is the catalogue row's; the base code goes along for the reviewer
    expect(column('Tên sản phẩm')).toEqual(['An Thịnh', 'Bổ Trợ Mới', 'Lạ', 'Không Mã'])
    expect(column('Loại sản phẩm')).toEqual(['BẢO HIỂM CHÍNH', 'BẢO HIỂM BỔ SUNG', 'BẢO HIỂM BỔ SUNG', 'BẢO HIỂM BỔ SUNG'])
    expect(column('Mã sản phẩm gốc')).toEqual([null, 'BS-OLD', null, null])
  })

  it('reads the lines without a "Loại sản phẩm" sheet, and nothing without a "Sản phẩm" sheet', () => {
    expect(readClientBookLines([LINES])).toMatchObject({ products: 4, catalogueCodes: null, missingCodes: [] })
    expect(readClientBookLines([TYPES])).toBeNull()
  })

  it('shows each sheet on its own before the check: Sản phẩm, then Loại sản phẩm with a code per row', () => {
    const shown = bookSheets([LINES, TYPES])
    expect(shown.map((item) => [item.kind, item.rows.length])).toEqual([
      ['products', 4],
      ['types', 2],
    ])
    expect(shown[1]).toMatchObject({ headers: ['Mã sản phẩm', 'Loại sản phẩm', 'Tên sản phẩm', 'Mã sản phẩm gốc'], letters: ['A', 'B', 'C', 'D'] })
    expect(shown[1].rows[1].cells).toEqual(['BS-NEW', 'BẢO HIỂM BỔ SUNG', 'Bổ Trợ Mới', 'BS-OLD'])
  })
})
