import { t } from '../i18n'
import type { LeadTracking } from './types'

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

/** The sheet's columns the API counts itself (`metric` of the lead list), apart from the catalogue's. */
const METRICS = new Set(['newToday', 'newThisWeek', 'newThisMonth', 'contacted', 'lateContact', 'nextMissed', 'otherSource'])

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
  if (code !== undefined) query[group === 'interest' ? 'interest' : group === 'care' ? 'care' : 'source'] = code
  else if (METRICS.has(metric)) query.metric = metric
  return query
}

