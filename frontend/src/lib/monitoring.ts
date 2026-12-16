import { t, tDynamic } from '../i18n'

/**
 * Decided 17/12/2026 (owner): Quản trị nền tảng > Giám sát hệ thống. The shapes of
 * GET /platform/monitoring and how its numbers are written.
 */
export const MONITORING_RANGES = ['1h', '24h', '7d'] as const
export type MonitoringRange = (typeof MONITORING_RANGES)[number]

export type ChartUnit = 'percent' | 'bytes' | 'bytesPerSecond' | 'perSecond' | 'seconds' | 'count'

export interface ServiceStatus {
  key: 'api' | 'realtime' | 'worker' | 'worker-heavy' | 'postgres' | 'valkey' | 'valkey-queue' | 'node'
  up: boolean
  /** An app process: when it started, in unix seconds. */
  startedAt: number | null
}

export interface MonitoringSummary {
  cpuPercent: number | null
  cpuCount: number | null
  load1: number | null
  memoryPercent: number | null
  memoryTotalBytes: number | null
  diskPercent: number | null
  diskFreeBytes: number | null
  diskTotalBytes: number | null
  uptimeSeconds: number | null
  databaseBytes: number | null
  failedJobs: number | null
}

export interface MonitoringChart {
  key: string
  unit: ChartUnit
  series: { name: string; points: [number, number | null][] }[]
}

export interface Monitoring {
  state: 'off' | 'unreachable' | 'ok'
  range: MonitoringRange
  step: number
  services: ServiceStatus[]
  summary: MonitoringSummary | null
  charts: MonitoringChart[]
}

const decimal = (digits: number) => new Intl.NumberFormat('vi-VN', { maximumFractionDigits: digits })
const one = decimal(1)
const two = decimal(2)

const BYTE_UNITS = ['B', 'KB', 'MB', 'GB', 'TB'] as const

/** 1.536 → "1,5 KB": powers of 1024, one decimal from KB up. */
export function formatBytes(bytes: number): string {
  let value = bytes
  let unit = 0
  while (Math.abs(value) >= 1024 && unit < BYTE_UNITS.length - 1) {
    value /= 1024
    unit += 1
  }
  return `${(unit === 0 ? decimal(0) : one).format(value)} ${BYTE_UNITS[unit]}`
}

/** A duration under a second in ms, otherwise in seconds. */
export function formatSeconds(seconds: number): string {
  return seconds < 1 ? `${decimal(0).format(seconds * 1000)} ms` : `${two.format(seconds)} s`
}

/** How long something has been running: "3 ngày 4 giờ", "2 giờ 5 phút", "40 phút". */
export function formatUptime(seconds: number): string {
  const days = Math.floor(seconds / 86_400)
  const hours = Math.floor((seconds % 86_400) / 3_600)
  const minutes = Math.floor((seconds % 3_600) / 60)
  if (days > 0) return t('monitoring.uptimeDays', { days, hours })
  if (hours > 0) return t('monitoring.uptimeHours', { hours, minutes })
  return t('monitoring.uptimeMinutes', { minutes: Math.max(minutes, 0) })
}

/** A value in its chart's unit. */
export function formatValue(unit: ChartUnit, value: number): string {
  switch (unit) {
    case 'percent':
      return `${one.format(value)}%`
    case 'bytes':
      return formatBytes(value)
    case 'bytesPerSecond':
      return `${formatBytes(value)}/s`
    case 'perSecond':
      return t('monitoring.perSecond', { value: two.format(value) })
    case 'seconds':
      return formatSeconds(value)
    case 'count':
      return decimal(0).format(value)
  }
}

/** A line's name in words (series names come from the API). */
export const seriesLabel = (name: string) => tDynamic(`monitoring.series.${name}`, name)
