import { describe, expect, it } from 'vitest'
import { columnLetter, templateSheets } from '../src/lib/templatePreview'
import type { RawSheet } from '../src/lib/spreadsheet'

/** Decided 04/12/2026: "Xem các cột" lists the columns of the template file itself. */
describe('template preview', () => {
  it('names columns as Excel does', () => {
    expect([0, 1, 25, 26, 27, 51, 52].map(columnLetter)).toEqual(['A', 'B', 'Z', 'AA', 'AB', 'AZ', 'BA'])
  })

  it('finds the header row under a title block, takes the next row as the example, skips the dictionary and lookups', () => {
    const sheets: RawSheet[] = [
      { name: '00_README', hidden: false, rows: [{ r: 1, cells: ['Sheet', 'Cột'] }] },
      {
        name: 'Danh sách',
        hidden: false,
        rows: [
          { r: 1, cells: ['DANH SÁCH HỢP ĐỒNG', null, null] },
          { r: 2, cells: ['Ngày báo cáo: 04/12/2026', null, null] },
          { r: 6, cells: ['STT', 'Số HĐBH', null, 'Bên mua BH'] },
          { r: 7, cells: [1, '000000123', null, 'NGUYỄN VĂN MẪU'] },
        ],
      },
      { name: '12_Lookups', hidden: false, rows: [{ r: 1, cells: ['list', 'value'] }] },
      { name: 'Ẩn', hidden: true, rows: [{ r: 1, cells: ['a', 'b'] }] },
    ]
    expect(templateSheets(sheets)).toEqual([
      {
        name: 'Danh sách',
        headerRow: 6,
        columns: [
          { letter: 'A', header: 'STT', example: '1' },
          { letter: 'B', header: 'Số HĐBH', example: '000000123' },
          { letter: 'D', header: 'Bên mua BH', example: 'NGUYỄN VĂN MẪU' },
        ],
      },
    ])
  })
})
