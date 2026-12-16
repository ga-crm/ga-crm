import { describe, expect, it } from 'vitest'
import { formatBytes, formatSeconds, formatUptime, formatValue, seriesLabel } from '../src/lib/monitoring'

describe('monitoring page numbers (decided 17/12/2026)', () => {
  it('writes sizes in powers of 1024 the Vietnamese way', () => {
    expect(formatBytes(512)).toBe('512 B')
    expect(formatBytes(1536)).toBe('1,5 KB')
    expect(formatBytes(8_321_429_504)).toBe('7,7 GB')
  })

  it('writes durations, uptimes and each unit', () => {
    expect(formatSeconds(0.0421)).toBe('42 ms')
    expect(formatSeconds(2.5)).toBe('2,5 s')
    expect(formatUptime(2 * 86_400 + 3 * 3_600)).toBe('2 ngày 3 giờ')
    expect(formatUptime(3_600 + 5 * 60)).toBe('1 giờ 5 phút')
    expect(formatUptime(40 * 60)).toBe('40 phút')
    expect(formatValue('percent', 27.84)).toBe('27,8%')
    expect(formatValue('bytesPerSecond', 2048)).toBe('2 KB/s')
    expect(formatValue('perSecond', 0.25)).toBe('0,25/giây')
  })

  it('names every line the API sends in words', () => {
    for (const name of ['cpu', 'memory', 'in', 'out', 'all', 'errors', 'p95', 'api', 'realtime', 'workers', 'connections', 'valkey', 'valkey-queue', 'waiting', 'active'])
      expect(seriesLabel(name)).not.toBe(name)
  })
})
