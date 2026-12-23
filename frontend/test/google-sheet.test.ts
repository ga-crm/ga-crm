import { describe, expect, it } from 'vitest'
import { agentChoicesOf, mappingOf, sheetFailure, warningIsNew } from '../src/lib/googleSheet'
import type { SheetLink, SheetRead } from '../src/lib/googleSheet'

const read: SheetRead = {
  title: 'Lead GA',
  tabs: [{ id: 7, name: 'Chia Lead' }],
  tabId: 7,
  headerRow: 1,
  rows: [],
  headers: [
    { index: 0, header: 'STT' },
    { index: 1, header: 'Tên khách hàng' },
    { index: 2, header: 'SĐT' },
  ],
  columns: [{ field: 'fullName', index: 1 }],
  agents: [
    { value: 'FC Trang', agentCode: '00100004' },
    { value: 'Ai đó', agentCode: null },
  ],
}
const link = (patch: Partial<SheetLink>) => ({ tabId: 7, enabled: true, status: 'BLOCKED', errorCode: null, errorDetail: null, problemSince: '2026-12-23T01:00:00Z', ...patch }) as SheetLink

describe('Google Sheet mapping (decided 23/12/2026)', () => {
  it('starts from the names, then keeps what was saved for the tab, wherever the column moved', () => {
    expect(mappingOf(read)).toEqual({ fullName: 1 })
    const saved = { tabId: 7, columns: [{ field: 'fullName', header: 'TÊN KHÁCH  HÀNG', index: 0 }, { field: 'phone', header: 'SĐT', index: 2 }, { field: 'email', header: 'Email', index: 3 }] }
    expect(mappingOf(read, saved)).toEqual({ fullName: 1, phone: 2 })
    expect(mappingOf(read, { ...saved, tabId: 8 })).toEqual({ fullName: 1 })
  })

  it('takes the agent picked, then the one saved, then the one the name is', () => {
    expect(agentChoicesOf(read, {})).toEqual({ 'FC Trang': '00100004', 'Ai đó': '' })
    const saved = { agents: [{ value: 'FC Trang', agentCode: null }, { value: 'Ai đó', agentCode: '00100005' }] }
    expect(agentChoicesOf(read, {}, saved)).toEqual({ 'FC Trang': '', 'Ai đó': '00100005' })
    expect(agentChoicesOf(read, { 'Ai đó': '00100009' }, saved)['Ai đó']).toBe('00100009')
  })
})

describe('Google Sheet warning (decided 23/12/2026)', () => {
  it('pops up once per problem of the automatic sync', () => {
    expect(warningIsNew(link({}), null)).toBe(true)
    expect(warningIsNew(link({}), '2026-12-23T01:00:00Z')).toBe(false)
    expect(warningIsNew(link({ problemSince: '2026-12-24T01:00:00Z' }), '2026-12-23T01:00:00Z')).toBe(true)
    expect(warningIsNew(link({ status: 'OK' }), null)).toBe(false)
    expect(warningIsNew(link({ enabled: false }), null)).toBe(false)
    // It passes by itself, so nobody is called
    expect(warningIsNew(link({ status: 'FAILED', errorCode: 'google_unavailable' }), null)).toBe(false)
    expect(warningIsNew(null, null)).toBe(false)
  })

  it('names the columns that are gone', () => {
    expect(sheetFailure(link({ status: 'FAILED', errorCode: 'google_sheet_columns', errorDetail: 'SỐ ĐIỆN THOẠI' }))).toContain('SỐ ĐIỆN THOẠI')
    expect(sheetFailure(link({ status: 'FAILED', errorCode: 'google_sheet_access' }))).toContain('Người xem')
  })
})
