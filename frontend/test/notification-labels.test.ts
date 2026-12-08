import { describe, expect, it } from 'vitest'
import vi from '../src/i18n/vi.json'
import { NOTIFICATION_TYPES, notificationText } from '../src/lib/notificationLabels'

const item = (type: string, data: Record<string, string | number>) => ({ id: '1', type, data, subject: 'Phạm Thu Hà', link: '/reports', read: false, createdAt: '2026-12-09T03:00:00Z' })

describe('notifications about the team (decided 09/12/2026)', () => {
  it('say who did what and how many, never the customer', () => {
    expect(notificationText(item('TEAM_CONTACT', { kind: 'CONTACT', count: 5 }))).toBe('Phạm Thu Hà đã ghi nhận 5 lần liên hệ khách.')
    expect(notificationText(item('TEAM_LEAD', { kind: 'LEAD_NEW', count: 1 }))).toBe('Phạm Thu Hà đã thêm 1 lead mới.')
    expect(notificationText(item('TEAM_LEAD', { kind: 'LEAD_STAGE', stage: 'MET', count: 2 }))).toBe('Phạm Thu Hà đã chuyển 2 lead sang giai đoạn Đã gặp.')
    expect(notificationText(item('TEAM_LEAD', { kind: 'LEAD_DROPPED', count: 1 }))).toBe('Phạm Thu Hà đã đánh dấu 1 lead là Chốt xịt hoặc Không quan tâm.')
    expect(notificationText(item('TEAM_CLIENT', { kind: 'CLIENT_NEW', count: 1 }))).toBe('Phạm Thu Hà đã thêm 1 khách hàng mới.')
    expect(notificationText(item('TEAM_CLIENT', { kind: 'POLICY_NEW', count: 3 }))).toBe('Phạm Thu Hà đã thêm 3 hợp đồng mới.')
  })

  it('NTF-3: every event of the settings page has a name and a hint', () => {
    for (const type of NOTIFICATION_TYPES) expect(vi).toMatchObject({ [`notificationType.${type}`]: expect.any(String), [`notificationType.${type}.hint`]: expect.any(String) })
  })
})
