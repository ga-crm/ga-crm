import { useQuery } from '@tanstack/react-query'
import { ChartPanel, TimeLines } from '../components/charts'
import { StatusTile, StatusTiles, StatusValue } from '../components/StatusTile'
import { Alert, Container, EmptyState, FilterBand, FilterField, Notice, Panel, Segmented, Spinner } from '../components/ui'
import { t, tDynamic } from '../i18n'
import { errorMessage } from '../lib/api'
import type { CellTone } from '../lib/cellTones'
import { MONITORING_RANGES, formatBytes, formatUptime, formatValue, seriesLabel, type Monitoring, type MonitoringRange, type MonitoringSummary } from '../lib/monitoring'
import { queries } from '../lib/queries'
import { useUrlState } from '../lib/useUrlState'

const LOAD = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 2 })

/** How often the page reads the numbers again; the API keeps a point every 30 seconds. */
const REFRESH_MS = 30_000

/** A share of a resource: calm under 70%, a warning from 70%, red from 90%. */
const loadTone = (percent: number | null): CellTone => (percent === null ? 'gray' : percent >= 90 ? 'red' : percent >= 70 ? 'amber' : 'ok')

/** `now`: when the numbers were read, in unix seconds. */
function Services({ data, now }: { data: Monitoring; now: number }) {
  return (
    <Panel aria-labelledby="monitoring-services">
      <h2 id="monitoring-services" className="text-subhead text-ink">
        {t('monitoring.servicesTitle')}
      </h2>
      <div className="mt-3">
        <StatusTiles>
          {data.services.map((service) => (
            <StatusTile
              key={service.key}
              label={tDynamic(`monitoring.service.${service.key}`, service.key)}
              tone={service.up ? 'ok' : 'red'}
              title={service.startedAt ? t('monitoring.runningFor', { time: formatUptime(now - service.startedAt) }) : undefined}
            >
              <StatusValue status={{ tone: service.up ? 'ok' : 'red', label: service.up ? t('monitoring.up') : t('monitoring.down') }} />
            </StatusTile>
          ))}
        </StatusTiles>
      </div>
    </Panel>
  )
}

function Summary({ summary }: { summary: MonitoringSummary }) {
  const dash = '–'
  const percent = (value: number | null) => (value === null ? dash : formatValue('percent', value))
  return (
    <StatusTiles>
      <StatusTile label={t('monitoring.cpu')} tone={loadTone(summary.cpuPercent)} title={summary.cpuCount ? t('monitoring.cpuCount', { count: summary.cpuCount }) : undefined}>
        {percent(summary.cpuPercent)}
      </StatusTile>
      <StatusTile label={t('monitoring.memory')} tone={loadTone(summary.memoryPercent)}>
        {percent(summary.memoryPercent)}
        {summary.memoryTotalBytes !== null && <span className="text-caption font-normal text-ink-meta">{t('monitoring.ofTotal', { total: formatBytes(summary.memoryTotalBytes) })}</span>}
      </StatusTile>
      <StatusTile label={t('monitoring.disk')} tone={loadTone(summary.diskPercent)}>
        {percent(summary.diskPercent)}
        {summary.diskFreeBytes !== null && <span className="text-caption font-normal text-ink-meta">{t('monitoring.free', { free: formatBytes(summary.diskFreeBytes) })}</span>}
      </StatusTile>
      <StatusTile
        label={t('monitoring.load')}
        tone={summary.load1 !== null && summary.cpuCount ? loadTone((summary.load1 / summary.cpuCount) * 100) : 'gray'}
        title={t('monitoring.loadHint')}
      >
        {summary.load1 === null ? dash : LOAD.format(summary.load1)}
        {summary.cpuCount !== null && <span className="text-caption font-normal text-ink-meta">{t('monitoring.cpuCount', { count: summary.cpuCount })}</span>}
      </StatusTile>
      <StatusTile label={t('monitoring.database')} tone="blue">
        {summary.databaseBytes === null ? dash : formatBytes(summary.databaseBytes)}
      </StatusTile>
      <StatusTile label={t('monitoring.failedJobs')} tone={summary.failedJobs ? 'amber' : 'ok'}>
        {summary.failedJobs === null ? dash : formatValue('count', summary.failedJobs)}
      </StatusTile>
      <StatusTile label={t('monitoring.uptime')} tone="blue">
        {summary.uptimeSeconds === null ? dash : formatUptime(summary.uptimeSeconds)}
      </StatusTile>
    </StatusTiles>
  )
}

function Charts({ data }: { data: Monitoring }) {
  return (
    <div className="grid gap-3 lg:grid-cols-2">
      {data.charts.map((chart) => {
        const title = tDynamic(`monitoring.chart.${chart.key}`, chart.key)
        const hasPoints = chart.series.some((series) => series.points.some(([, value]) => value !== null))
        return (
          <ChartPanel key={chart.key} id={`chart-${chart.key}`} title={title} note={tDynamic(`monitoring.chartNote.${chart.key}`, '')}>
            {hasPoints ? (
              <TimeLines
                description={title}
                series={chart.series.map((series) => ({ name: seriesLabel(series.name), points: series.points }))}
                format={(value) => formatValue(chart.unit, value)}
                max={chart.unit === 'percent' ? 100 : undefined}
              />
            ) : (
              <EmptyState>{t('monitoring.noPoints')}</EmptyState>
            )}
          </ChartPanel>
        )
      })}
    </div>
  )
}

/**
 * Decided 17/12/2026 (owner): how the servers are doing, for the Platform Admin. The numbers come
 * from VictoriaMetrics on the server (deploy/README.md, "Giám sát"); none belongs to a GA.
 */
export function MonitoringPage() {
  const url = useUrlState()
  const range = (url.oneOf('range', MONITORING_RANGES) || '1h') as MonitoringRange
  const monitoring = useQuery({ ...queries.monitoring(range), refetchInterval: REFRESH_MS })
  const data = monitoring.data

  return (
    <>
      <FilterBand className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0 sm:flex-1">
          <h2 className="text-subhead text-ink">{t('monitoring.title')}</h2>
          <p className="mt-1 min-h-5 text-caption text-ink-meta">{t('monitoring.subtitle')}</p>
        </div>
        <FilterField label={t('monitoring.period')} className="sm:w-auto sm:flex-none">
          <Segmented
            label={t('monitoring.period')}
            value={range}
            options={MONITORING_RANGES.map((value) => ({ value, label: t(`monitoring.range.${value}`) }))}
            onValueChange={(value) => url.set({ range: value === '1h' ? null : value })}
          />
        </FilterField>
      </FilterBand>

      <Container className="flex-none space-y-3 pb-3">
        {monitoring.isPending && <Spinner />}
        {monitoring.isError && <Alert>{errorMessage(monitoring.error)}</Alert>}
        {data?.state === 'off' && <Notice>{t('monitoring.off')}</Notice>}
        {data?.state === 'unreachable' && <Alert>{t('monitoring.unreachable')}</Alert>}
        {data?.state === 'ok' && (
          <>
            <Services data={data} now={monitoring.dataUpdatedAt / 1000} />
            {data.summary && <Summary summary={data.summary} />}
            <Charts data={data} />
          </>
        )}
      </Container>
    </>
  )
}
