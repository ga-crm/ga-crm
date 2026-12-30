import { t } from '../i18n'
import { CARE_RESULTS } from './care'
import type { LeadTracking, LeadTrackingRow } from './types'

/** The sheet's own row of totals in the URL (`agent`): the whole GA, or the whole line. */
export const TOTAL_ROW = 'ALL'

/**
 * Decided 15/12/2026 (owner): the choices of the sort bar above the sheet, one per column and with
 * the same keys, grouped as the sheet's headers are.
 */
export function trackingSortOptions(columns: LeadTracking['columns']): { group: string | null; options: { key: string; label: string }[] }[] {
  return [
    {
      group: null,
      options: [
        { key: 'agent', label: t('leads.tracking.agent') },
        { key: 'total', label: t('leads.tracking.total') },
        { key: 'newToday', label: t('leads.tracking.newToday') },
        { key: 'newThisWeek', label: t('leads.tracking.newThisWeek') },
        { key: 'newThisMonth', label: t('leads.tracking.newThisMonth') },
        { key: 'contacted', label: t('leads.tracking.contacted') },
        { key: 'lateContact', label: t('leads.tracking.lateContact') },
        { key: 'nextMissed', label: t('leads.tracking.nextMissed') },
      ],
    },
    { group: t('leads.tracking.interests'), options: columns.interests.map((item) => ({ key: `interest:${item.code}`, label: item.label })) },
    {
      group: t('leads.tracking.careStatuses'),
      // Decided 20/12/2026 (owner): "Tiềm năng cao" and "Tiềm năng thấp" are values of the catalogue, a column each
      options: columns.careStatuses.map((item) => ({ key: `care:${item.code}`, label: item.label })),
    },
    {
      group: t('leads.tracking.sources'),
      options: [...columns.sources.map((item) => ({ key: `source:${item.code}`, label: item.label })), { key: 'otherSource', label: t('leads.tracking.otherSource') }],
    },
  ]
}

/** Decided 17/12/2026 (owner): every count column's key, the ones a count opens in the dialog. */
export const trackingKeys = (columns: LeadTracking['columns']): string[] =>
  trackingSortOptions(columns)
    .flatMap((group) => group.options)
    .map((option) => option.key)
    .filter((key) => key !== 'agent')

/** The title of a count column, as its header says it. */
export const trackingColumnLabel = (columns: LeadTracking['columns'], key: string): string =>
  trackingSortOptions(columns)
    .flatMap((group) => group.options)
    .find((option) => option.key === key)?.label ?? key

/** The code of the leads with no interest, or no care result, written yet; the lead list filters by it too. */
export const NOT_SET = 'NONE'

const GROUPS = { interest: 'interests', care: 'careStatuses', result: 'results' } as const
/** The dialog's groups that add up to the total; `result` is the latest care entry's (owner, 30/12/2026). */
export type CountGroup = keyof typeof GROUPS
const isCountGroup = (group: string): group is CountGroup => group in GROUPS

/**
 * Decided 30/12/2026 (owner): the counts of a group in the dialog, which add up to the row's total:
 * the catalogue's values, then those it hides but leads still hold, then the leads with none written.
 */
export function groupKeys(row: LeadTrackingRow, columns: LeadTracking['columns'], group: CountGroup): string[] {
  const listed: string[] = group === 'result' ? [...CARE_RESULTS] : columns[GROUPS[group]].map((item) => item.code)
  const held = Object.keys(row[GROUPS[group]]).filter((code) => !listed.includes(code))
  return [...listed, ...held, NOT_SET].map((code) => `${group}:${code}`)
}

/** Every count the dialog may open: the sheet's columns and the rest of its groups. */
export const dialogKeys = (row: LeadTrackingRow, columns: LeadTracking['columns']): string[] => [
  ...new Set([...trackingKeys(columns), ...groupKeys(row, columns, 'interest'), ...groupKeys(row, columns, 'care'), ...groupKeys(row, columns, 'result')]),
]

/** One count of a row, by its column's key; the row's total for none. */
export function trackingValue(row: LeadTrackingRow, key: string): number {
  const [group, code] = key.split(':')
  if (code !== undefined && isCountGroup(group)) {
    const counts = row[GROUPS[group]]
    return code === NOT_SET ? row.total - Object.values(counts).reduce((sum, n) => sum + n, 0) : (counts[code] ?? 0)
  }
  if (code !== undefined) return row.sources[code] ?? 0
  return METRICS.has(key) ? (row[key as TrackingMetric] ?? 0) : row.total
}

/**
 * Decided 30/12/2026 (owner): customers who handed in an application or were won are on the client
 * side, so the dialog leaves them out of every list but "Đã chốt" itself (asked for by its count or
 * by the sheet's care filter).
 */
export const leavesClientsOut = (metric: string, care?: string) => metric !== 'care:WON' && care !== 'WON'

/** The sheet's columns the API counts itself (`metric` of the lead list), apart from the catalogue's. */
const METRIC_KEYS = ['newToday', 'newThisWeek', 'newThisMonth', 'contacted', 'lateContact', 'nextMissed', 'otherSource'] as const
type TrackingMetric = (typeof METRIC_KEYS)[number]
const METRICS = new Set<string>(METRIC_KEYS)

/**
 * Decided 17/12/2026 (owner): the lead list's filter behind one count of the sheet: the agent (none
 * for the totals), the sheet's date range, and the column's own condition.
 */
export function cellLeadsQuery(key: string, metric: string, range: { from: string; to: string; care?: string }): Record<string, string> {
  const query: Record<string, string> = {}
  if (key !== TOTAL_ROW) query.assignee = key
  if (range.from) query.from = range.from
  if (range.to) query.to = range.to
  // Decided 22/12/2026 (owner): the sheet's care filter, so the leads match the count
  if (range.care) query.care = range.care
  const [group, code] = metric.split(':')
  if (code !== undefined) query[group === 'result' ? 'careResult' : group === 'interest' || group === 'care' ? group : 'source'] = code
  else if (METRICS.has(metric)) query.metric = metric
  return query
}

