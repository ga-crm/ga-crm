import { useQuery } from '@tanstack/react-query'
import { StageBadge } from './StageBadge'
import { X } from 'lucide-react'
import { Link } from 'react-router-dom'
import { DateRangeFilter } from './DateRangeFilter'
import { LeadTrackingTable, TrackingSortBar, UNASSIGNED } from './LeadTrackingTable'
import { NOT_SET, TOTAL_ROW, cellLeadsQuery, dialogKeys, groupKeys, leavesClientsOut, trackingColumnLabel, trackingValue } from '../lib/leadTracking'
import type { CountGroup } from '../lib/leadTracking'
import type { TrackingSort } from './LeadTrackingTable'
import type { SortOrder } from './DataTable'
import { Alert, Badge, Button, Container, Dialog, DialogBody, DialogFooter, EmptyState, FilterField, LinkButton, NotSet, PhoneLine, Select, Spinner } from './ui'
import { formatDate, t } from '../i18n'
import { errorMessage } from '../lib/api'
import { careResultLabel, isCareResult, isUnlogged } from '../lib/care'
import { careIcon, careTone, interestIcon, interestTone } from '../lib/leadLabels'
import { useLeadOptions } from '../lib/leadOptions'
import { readDateRange } from '../lib/dateRange'
import { queries } from '../lib/queries'
import { vietnamToday } from '../lib/reportPeriods'
import type { LeadTracking, LeadTrackingRow } from '../lib/types'
import type { useUrlState } from '../lib/useUrlState'

const PANEL_PAGE_SIZE = 20

const keyOf = (row: LeadTrackingRow) => row.agentCode ?? UNASSIGNED
const nameOf = (key: string, row: LeadTrackingRow) => (key === TOTAL_ROW ? t('leads.tracking.all') : row.agentCode ? (row.name ?? row.agentCode) : t('leads.unassigned'))

/** A count that draws the eye only when it is not zero. */
function Count({ value, warn = false }: { value: number; warn?: boolean }) {
  return <span className={`tabular-nums ${value === 0 ? 'text-ink-meta' : warn ? 'font-medium text-warning' : 'text-ink'}`}>{value}</span>
}

/**
 * Decided 09/12/2026 (owner): every agent with how many leads they hold. Decided 13/12/2026 (owner):
 * laid out as the GA's tracking sheet. Decided 17/12/2026 (owner): a count opens, in a dialog, the
 * leads behind it (the agent, the sheet's dates and the column's condition); the agent's name opens
 * all their leads of the sheet, beside the same numbers as their row. The agent and the column live
 * in the URL (`agent`, `metric`), so a reload keeps them. Phones are masked by the API (PDP-3).
 */
export function LeadAgentOverview({ url }: { url: ReturnType<typeof useUrlState> }) {
  // Decided 15/12/2026 (owner): the leads received from one day to another, read from the URL
  // strictly (lib/dateRange.ts), so a hand-edited link never sends a range the API refuses
  const today = vietnamToday()
  const dates = readDateRange({ from: url.get('from'), to: url.get('to') }, today)
  // Decided 22/12/2026 (owner): only the leads with one care result, as the lead list filters; a code
  // from the URL counts only once the GA's catalogue knows it (CLAUDE.md rule 11)
  const catalogue = useLeadOptions()
  const careCodes = catalogue.all('care_status').map((option) => option.code)
  const care = catalogue.ready ? url.oneOf('care', ['NONE', ...careCodes]) : ''
  const range = { ...dates, care }
  const sheet = useQuery({ ...queries.leadTracking(range), enabled: catalogue.ready || !url.get('care') })
  const chosenKey = url.get('agent')
  const chosen = sheet.data ? rowOf(sheet.data, chosenKey) : undefined
  const metric = sheet.data ? url.oneOf('metric', dialogKeys(chosen ?? sheet.data.total, sheet.data.columns)) : ''
  const choose = (key: string, column?: string) => url.set({ agent: key, metric: column ?? null, agentPage: null }, { push: true })
  // Decided 15/12/2026 (owner): the sheet sorts by any column; the URL keeps it across a reload
  const sort: TrackingSort = { key: url.get('sort') || null, order: (url.oneOf('order', ['asc', 'desc']) || null) as SortOrder }
  const onSort = (next: TrackingSort) => url.set({ sort: next.key, order: next.order })
  const close = () => url.set({ agent: null, metric: null, agentPage: null })

  return (
    <>
      <TrackingSortBar columns={sheet.data?.columns} sort={sort} onSort={onSort}>
        <DateRangeFilter from={range.from} to={range.to} today={today} onChange={(next) => url.set({ from: next.from || null, to: next.to || null })} />
        <FilterField label={t('leads.care')} className="sm:w-48 sm:flex-none">
          <Select value={care} onChange={(event) => url.set({ care: event.target.value || null, agent: null, metric: null, agentPage: null })}>
            <option value="">{t('leads.allCare')}</option>
            <option value="NONE">{t('leads.noCare')}</option>
            {catalogue.all('care_status').map((option) => (
              <option key={option.id} value={option.code}>
                {option.label}
              </option>
            ))}
          </Select>
        </FilterField>
      </TrackingSortBar>
      <Container className="flex flex-col gap-4 pb-4 md:min-h-0 md:flex-1 md:pb-6">
        {/* The list card's frame (ui.tsx Card) */}
        <div className="list-card flex min-w-0 flex-none flex-col rounded-lg border border-band bg-canvas p-3 has-[>.data-grid]:overflow-hidden has-[>.data-grid]:p-0 md:min-h-0 md:flex-1 md:p-4 md:has-[>.data-grid]:p-0">
          {sheet.isPending && <Spinner />}
          {sheet.isError && <Alert className="m-4">{errorMessage(sheet.error)}</Alert>}
          {sheet.data && sheet.data.items.length === 0 && <EmptyState>{t('leads.byAgent.empty')}</EmptyState>}
          {sheet.data && sheet.data.items.length > 0 && <LeadTrackingTable data={sheet.data} chosenKey={chosenKey} chosenMetric={metric} onChoose={choose} sort={sort} onSort={onSort} />}
        </div>

        <Dialog
          title={chosen && chosenKey ? nameOf(chosenKey, chosen) : ''}
          description={chosen?.agentCode && chosenKey !== TOTAL_ROW ? [chosen.rank, chosen.agentCode].filter(Boolean).join(' · ') : undefined}
          size="2xl"
          open={!!chosen}
          onClose={close}
        >
          {chosen && chosenKey && sheet.data && (
            <AgentLeads
              key={chosenKey}
              rowKey={chosenKey}
              row={chosen}
              columns={sheet.data.columns}
              range={range}
              metric={metric}
              onMetric={(next) => url.set({ metric: next || null, agentPage: null })}
              url={url}
              onClose={close}
            />
          )}
        </Dialog>
      </Container>
    </>
  )
}

/** The row a key names: the totals, the leads nobody holds, or an agent. */
function rowOf(data: LeadTracking, key: string): LeadTrackingRow | undefined {
  if (!key) return undefined
  if (key === TOTAL_ROW) return data.total
  return data.items.find((row) => keyOf(row) === key)
}

/** One number of the dialog: it shows that column's leads, or all of them again when it is the one shown. */
function Figure({ label, value, active, warn = false, onPick }: { label: string; value: number; active: boolean; warn?: boolean; onPick: () => void }) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onPick}
      className={`flex min-w-0 cursor-pointer flex-col items-start justify-end rounded-md border px-2.5 py-1.5 text-left transition-colors duration-200 ease-out motion-reduce:transition-none ${active ? 'border-primary bg-band-blue' : 'border-transparent hover:bg-chrome'}`}
    >
      {/* A long title takes two lines, so the numbers of a row still line up */}
      <span className="line-clamp-2 w-full text-caption leading-tight text-ink-meta" title={label}>
        {label}
      </span>
      <span className="text-subhead">
        <Count value={value} warn={warn} />
      </span>
    </button>
  )
}

/**
 * Decided 17/12/2026 (owner): the dialog: the same numbers as the row on the sheet, each opening its
 * leads, and the leads of the column chosen (all of the row's when none).
 */
function AgentLeads({
  rowKey,
  row,
  columns,
  range,
  metric,
  onMetric,
  url,
  onClose,
}: {
  rowKey: string
  row: LeadTrackingRow
  columns: LeadTracking['columns']
  range: { from: string; to: string; care?: string }
  metric: string
  onMetric: (metric: string) => void
  url: ReturnType<typeof useUrlState>
  onClose: () => void
}) {
  const catalogue = useLeadOptions()
  const page = Math.max(1, Number(url.get('agentPage')) || 1)
  const filter = cellLeadsQuery(rowKey, metric, range)
  const leads = useQuery(queries.leads({ page, pageSize: PANEL_PAGE_SIZE, ...filter, ...(leavesClientsOut(metric, range.care) && { notClient: '1' }) }))
  const items = leads.data?.items ?? []
  const hidden = leads.data && !leads.isPlaceholderData && leavesClientsOut(metric, range.care) ? trackingValue(row, metric) - leads.data.total : 0
  const pick = (key: string) => () => onMetric(key === metric || key === 'total' ? '' : key)
  // A value the catalogue hides has no column, so its name comes from the catalogue itself
  const labelOf = (key: string) => {
    const [group, code] = key.split(':')
    if (group === 'result') return isCareResult(code) ? careResultLabel(code) : t('leads.byAgent.noResult')
    if (group !== 'interest' && group !== 'care') return trackingColumnLabel(columns, key)
    return code === NOT_SET ? t('common.notSet') : catalogue.label(group === 'care' ? 'care_status' : 'interest', code)
  }
  const counts = (group: CountGroup) => groupKeys(row, columns, group).map((key) => ({ key, value: trackingValue(row, key) }))
  const figure = (key: string, value: number, options: { warn?: boolean } = {}) => (
    <Figure key={key} label={labelOf(key)} value={value} active={key === 'total' ? !metric : key === metric} warn={options.warn} onPick={pick(key)} />
  )
  // The catalogue's groups list only the values the row has, so the dialog stays short
  const group = (title: string, entries: { key: string; value: number }[], always: (key: string) => boolean = () => false) => {
    const shown = entries.filter((entry) => entry.value > 0 || always(entry.key))
    return (
      <section className="border-t border-band px-4 py-3">
        <h3 className="mb-1.5 px-2.5 text-caption font-medium text-ink">{title}</h3>
        {shown.length === 0 ? <p className="px-2.5 text-caption text-ink-meta">{t('leads.byAgent.noneInGroup')}</p> : <div className="grid grid-cols-2 gap-1">{shown.map((entry) => figure(entry.key, entry.value))}</div>}
      </section>
    )
  }
  // The lead list opens on the same leads, but for the counts it has no filter of; the leads of
  // nobody are in "Lead chưa phân công"
  const unassigned = rowKey === UNASSIGNED
  const listQuery = new URLSearchParams(Object.entries(filter).filter(([key]) => key !== 'metric' && key !== 'careResult' && !(unassigned && key === 'assignee')))
  const listLink = unassigned ? `/leads/pool?${listQuery}` : `/leads?tab=all&${listQuery}`
  return (
    <>
      {/* Decided 10/12/2026 (owner): numbers on the left, the customers on the right, each scrolling on its own */}
      <DialogBody className="flex flex-col px-0 pt-0 md:grid md:grid-cols-[22rem_minmax(0,1fr)] md:grid-rows-[minmax(0,1fr)] md:overflow-hidden">
        <div className="flex flex-col border-b border-band md:min-h-0 md:overflow-y-auto md:border-r md:border-b-0">
          <section className="px-4 pt-4 pb-3">
            <h3 className="mb-1.5 px-2.5 text-caption font-medium text-ink">{t('leads.byAgent.overviewTitle')}</h3>
            <div className="grid grid-cols-2 gap-1">
              {figure('total', row.total)}
              {figure('newToday', row.newToday)}
              {figure('newThisWeek', row.newThisWeek)}
              {figure('newThisMonth', row.newThisMonth)}
              {figure('contacted', row.contacted)}
              {figure('lateContact', row.lateContact, { warn: true })}
              {figure('nextMissed', row.nextMissed, { warn: true })}
            </div>
          </section>
          {/* Decided 30/12/2026 (owner): with the leads nothing is written for, so each group adds up to the total */}
          {group(t('leads.tracking.interests'), counts('interest'))}
          {group(t('leads.tracking.careStatuses'), counts('care'))}
          {/* Decided 30/12/2026 (owner): what came of the latest contact, every result of the care form shown */}
          {group(t('leads.byAgent.results'), counts('result'), (key) => key !== `result:${NOT_SET}`)}
          {group(t('leads.tracking.sources'), [
            ...columns.sources.map((item) => ({ key: `source:${item.code}`, value: row.sources[item.code] ?? 0 })),
            { key: 'otherSource', value: row.otherSource },
          ])}
        </div>

        {/* The numbers set the dialog's height; the list scrolls within it, so no gap is left under them */}
        <div className="md:relative">
          <section aria-labelledby="by-agent-customers" className="flex flex-col md:absolute md:inset-0">
            <h3 id="by-agent-customers" className="mb-0 flex min-h-9 flex-none items-center gap-2 px-6 pt-3 pb-1.5 text-caption font-medium text-ink">
              <span className="min-w-0 truncate">{metric === `interest:${NOT_SET}` ? t('leads.noInterest') : metric === `care:${NOT_SET}` ? t('leads.noCare') : metric ? labelOf(metric) : t('leads.byAgent.customers')}</span>
              {leads.data && <span className="font-normal tabular-nums text-ink-meta">{leads.data.total}</span>}
              {/* Decided 17/12/2026 (owner): back to all the row's leads */}
              {metric && (
                <Button variant="ghost" className="ml-auto" onClick={() => onMetric('')}>
                  <X aria-hidden size={14} />
                  {t('leads.byAgent.showAll')}
                </Button>
              )}
            </h3>
            {/* Decided 30/12/2026 (owner): why the list is shorter than the count beside it */}
            {hidden > 0 && <p className="flex-none px-6 pb-2 text-caption text-ink-meta">{t('leads.byAgent.clientsHidden', { count: hidden })}</p>}
            {/* Decided 10/12/2026 (owner): the list runs the full width of its column, edge to edge */}
            <div className="border-t border-band md:min-h-0 md:flex-1 md:overflow-y-auto">
              {leads.isPending && <Spinner />}
              {leads.isError && (
                <div className="px-6 py-3">
                  <Alert>{errorMessage(leads.error)}</Alert>
                </div>
              )}
              {leads.data && items.length === 0 && <p className="px-6 py-3 text-caption text-ink-meta">{t(metric ? 'leads.byAgent.noCustomersHere' : 'leads.byAgent.noCustomers')}</p>}
              {items.length > 0 && (
                <ul className="divide-y divide-band border-b border-band">
                  {items.map((lead) => (
                    <li key={lead.id} className="flex flex-col gap-1 px-6 py-3 text-caption">
                      <span className="flex items-center gap-2">
                        <Link to={`/leads/${lead.id}`} className="min-w-0 flex-1 truncate font-medium text-primary hover:underline">
                          {lead.fullName}
                        </Link>
                        <StageBadge stage={lead.stage} />
                      </span>
                      <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
                        <PhoneLine phone={lead.phone} name={lead.fullName} label={false} />
                        {lead.interest ? (
                          <Badge tone={interestTone(lead.interest)} icon={interestIcon(lead.interest)}>
                            {catalogue.label('interest', lead.interest)}
                          </Badge>
                        ) : (
                          <NotSet tag />
                        )}
                        {lead.careStatus && (
                          <Badge tone={careTone(lead.careStatus)} icon={careIcon(lead.careStatus)}>
                            {catalogue.label('care_status', lead.careStatus)}
                          </Badge>
                        )}
                      </span>
                      {/* Decided 10/12/2026 (owner): when the agent last reached them and what they wrote */}
                      <span className="flex flex-wrap items-center gap-x-3 gap-y-1 text-ink-meta">
                        {/* Decided 20/12/2026 (owner): past "Mới" a lead must have a contact logged */}
                        <span className={lead.lastContactAt ? '' : 'text-warning'}>
                          {lead.lastContactAt
                            ? t('leads.byAgent.lastContact', {
                                date: formatDate(lead.lastContactAt),
                              })
                            : t(isUnlogged(lead) ? 'leads.unlogged' : 'leads.byAgent.neverContacted')}
                        </span>
                        <span className="ml-auto">
                          {t('leads.byAgent.updated', {
                            date: formatDate(lead.updatedAt),
                          })}
                        </span>
                      </span>
                      {lead.description?.trim() ? (
                        <p className="line-clamp-2 text-ink-body" title={lead.description}>
                          <span className="text-ink-meta">{t('leads.description')}: </span>
                          {lead.description}
                        </p>
                      ) : (
                        <p className="text-ink-meta">{t('leads.byAgent.noProgress')}</p>
                      )}
                    </li>
                  ))}
                </ul>
              )}
              {leads.data && leads.data.total > PANEL_PAGE_SIZE && (
                <nav aria-label={t('leads.byAgent.pages')} className="flex items-center gap-2 px-6 py-2 text-caption text-ink-meta">
                  <span className="tabular-nums">
                    {t('leads.byAgent.range', {
                      from: (page - 1) * PANEL_PAGE_SIZE + 1,
                      to: Math.min(page * PANEL_PAGE_SIZE, leads.data.total),
                      total: leads.data.total,
                    })}
                  </span>
                  <span className="ml-auto flex gap-1">
                    <Button variant="ghost" disabled={page <= 1} onClick={() => url.set({ agentPage: page > 2 ? page - 1 : null })}>
                      {t('leads.byAgent.previous')}
                    </Button>
                    <Button variant="ghost" disabled={page * PANEL_PAGE_SIZE >= leads.data.total} onClick={() => url.set({ agentPage: page + 1 })}>
                      {t('leads.byAgent.next')}
                    </Button>
                  </span>
                </nav>
              )}
            </div>
          </section>
        </div>
      </DialogBody>
      <DialogFooter>
        {/* Decided 15/12/2026 (owner): the sheet has its own screen, so this opens the lead list */}
        <LinkButton variant="ghost" to={listLink}>
          {t('leads.byAgent.openList')}
        </LinkButton>
        <Button onClick={onClose}>{t('common.close')}</Button>
      </DialogFooter>
    </>
  )
}
