import { describe, expect, it } from 'vitest'
import { policyStatus } from '../src/lib/statusCell'

/** CUS-10 (decided 21/12/2026, owner): red only for a policy that lapsed or ended, as the API counts it. */
describe('policy status colours', () => {
  it('in force is green, lapsed or ended is red', () => {
    expect(policyStatus('Đang hiệu lực')?.tone).toBe('ok')
    for (const status of ['Mất hiệu lực', 'Đã hủy', 'Chấm dứt', 'Từ chối', 'Thanh lý']) expect(policyStatus(status)?.tone).toBe('red')
  })

  it('waiting to be issued, or a word that only contains "huy", is not lapsed', () => {
    for (const status of ['Chờ phát hành', 'Đã phát hành', 'Đang thẩm định', 'Chuyển nhượng']) expect(policyStatus(status)?.tone).toBe('amber')
    expect(policyStatus('Đáo hạn')?.tone).toBe('violet')
  })
})
