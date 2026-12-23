import { describe, expect, it } from 'vitest'
import vi from '../src/i18n/vi.json'
import { bySection, daySection } from '../src/lib/notificationKinds'
import { NOTIFICATION_TYPES, notificationDetail, notificationText } from '../src/lib/notificationLabels'
import type { NotificationItem } from '../src/lib/types'

const item = (type: string, data: Record<string, string | number>, more: Partial<NotificationItem> = {}): NotificationItem => ({ id: '1', type, group: 'team', data, subject: 'Phạm Thu Hà', link: '/leads?tab=all', read: false, createdAt: '2026-12-09T03:00:00Z', ...more })

describe('notifications about the team (decided 09/12/2026)', () => {
  it('say who did what and how many, never the customer', () => {
    expect(notificationText(item('TEAM_CONTACT', { kind: 'CONTACT', count: 5 }))).toBe('Phạm Thu Hà đã ghi nhận 5 lần liên hệ khách.')
    expect(notificationText(item('TEAM_LEAD', { kind: 'LEAD_NEW', count: 1 }))).toBe('Phạm Thu Hà đã thêm 1 lead mới.')
    expect(notificationText(item('TEAM_LEAD', { kind: 'LEAD_STAGE', stage: 'MET', count: 2 }))).toBe('Phạm Thu Hà đã chuyển 2 lead sang giai đoạn Đã gặp.')
    expect(notificationText(item('TEAM_LEAD', { kind: 'LEAD_DROPPED', count: 1 }))).toBe('Phạm Thu Hà đã đánh dấu 1 lead là Chốt xịt hoặc Không quan tâm.')
    expect(notificationText(item('TEAM_CLIENT', { kind: 'CLIENT_NEW', count: 1 }))).toBe('Phạm Thu Hà đã thêm 1 khách hàng mới.')
    expect(notificationText(item('TEAM_CLIENT', { kind: 'CLIENT_CONTACT', count: 2 }))).toBe('Phạm Thu Hà đã ghi nhận 2 lần liên hệ khách hàng.')
    expect(notificationText(item('TEAM_CLIENT', { kind: 'POLICY_NEW', count: 3 }))).toBe('Phạm Thu Hà đã thêm 3 hợp đồng mới.')
  })

  it('say why the Google Sheet stopped (decided 23/12/2026)', () => {
    expect(notificationText(item('SHEET_SYNC', { kind: 'BLOCKED', count: 3 }))).toBe('Google Sheet còn 3 chỗ lỗi nên chưa đồng bộ lead.')
    expect(notificationText(item('SHEET_SYNC', { kind: 'BLOCKED', sheet: 'CLIENTS', count: 1 }))).toBe('Google Sheet còn 1 chỗ lỗi nên chưa đồng bộ khách hàng.')
    expect(notificationText(item('SHEET_SYNC', { kind: 'FAILED', count: 0 }))).toBe('Không đọc được Google Sheet nên chưa đồng bộ lead.')
  })

  it('NTF-3: every event of the settings page has a name and a hint', () => {
    for (const type of NOTIFICATION_TYPES) expect(vi).toMatchObject({ [`notificationType.${type}`]: expect.any(String), [`notificationType.${type}.hint`]: expect.any(String) })
  })
})

describe('notices name who they are about (decided 16/12/2026)', () => {
  it('names up to three leads or clients, then says how many more', () => {
    const lead = (names: string[], total: number) => item('TEAM_LEAD', { kind: 'LEAD_NEW', count: total }, { records: { names, total } })
    expect(notificationDetail(lead(['chị Lan'], 1))).toBe('chị Lan')
    expect(notificationDetail(lead(['chị Lan', 'anh Hùng', 'cô Ngọc'], 5))).toBe('chị Lan, anh Hùng, cô Ngọc và 2 lead khác')
    expect(notificationDetail(item('TEAM_CLIENT', { kind: 'CLIENT_NEW', count: 4 }, { records: { names: ['Ông Bình'], total: 4 } }))).toBe('Ông Bình và 3 khách khác')
    expect(notificationDetail(lead([], 0))).toBe(vi['notification.leadsGone'])
    // A notice about no record has no second line
    expect(notificationDetail(item('TASKS_OVERDUE', { count: 2 }))).toBeNull()
  })

  it('reads by Vietnam day: today, yesterday, before', () => {
    // 01:00 on 17/12 in Vietnam
    const now = Date.parse('2026-12-16T18:00:00Z')
    expect(daySection('2026-12-16T17:10:00Z', now)).toBe('today')
    expect(daySection('2026-12-16T16:30:00Z', now)).toBe('yesterday')
    expect(daySection('2026-12-15T10:00:00Z', now)).toBe('earlier')
    const at = (id: string, createdAt: string) => item('TASK_DUE', {}, { id, createdAt })
    const sections = bySection([at('a', '2026-12-16T17:50:00Z'), at('b', '2026-12-16T17:10:00Z'), at('c', '2026-12-16T09:00:00Z'), at('d', '2026-12-01T09:00:00Z')], now)
    expect(sections.map(({ section, items }) => [section, items.map((entry) => entry.id)])).toEqual([
      ['today', ['a', 'b']],
      ['yesterday', ['c']],
      ['earlier', ['d']],
    ])
  })
})

