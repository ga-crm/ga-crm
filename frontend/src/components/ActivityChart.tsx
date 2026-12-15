import { HorizontalBars } from './charts'
import { EmptyState } from './ui'
import { t } from '../i18n'
import type { ReportRow } from '../lib/types'

/**
 * Decided 15/12/2026 (owner): how much each agent does, as a bar per agent: the activities with
 * customers that R2 counts (its "Tổng"), the comments they wrote on leads and clients and (16/12/2026)
 * their own notes ("Tiến độ tư vấn"), the most active first. Built from the R2 rows already on the page, so it follows the same scope (RPT-3).
 */
export function ActivityChart({ rows }: { rows: readonly ReportRow[] }) {
  const agents = rows
    .filter((row) => row.kind === 'agent')
    .map((row) => ({ label: row.name ?? row.agentCode ?? '', values: [row.values.total ?? 0, row.values.COMMENT ?? 0, row.values.NOTE ?? 0] }))
    .map((row) => ({ ...row, sum: row.values.reduce((sum, n) => sum + n, 0) }))
    .filter((row) => row.sum > 0)
    .sort((a, b) => b.sum - a.sum || a.label.localeCompare(b.label, 'vi'))
  return (
    // The list card is the frame already, so the chart sits straight in it and scrolls inside it
    <section aria-labelledby="activity-chart" className="min-h-0 flex-1 overflow-y-auto">
      <h2 id="activity-chart" className="text-subhead text-ink">
        {t('reports.chart.title')}
      </h2>
      <p className="mt-1 mb-3 text-caption text-ink-meta">{t('reports.chart.note')}</p>
      {agents.length === 0 ? (
        <EmptyState>{t('reports.chart.empty')}</EmptyState>
      ) : (
        <HorizontalBars stacked rows={agents} series={[t('reports.chart.activities'), t('reports.chart.comments'), t('reports.chart.notes')]} description={t('reports.chart.description')} />
      )}
    </section>
  )
}
