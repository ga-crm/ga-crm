import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { DataTable } from './DataTable'
import { Alert, Badge, Button, Container, Dialog, DialogBody, DialogFooter, EmptyState, NotSet, PhoneLine, Spinner } from './ui'
import { formatDate, t, tDynamic } from '../i18n'
import { errorMessage } from '../lib/api'
import { careIcon, careTone, interestIcon, interestTone } from '../lib/leadLabels'
import { useLeadOptions } from '../lib/leadOptions'
import { queries } from '../lib/queries'
import { LEAD_STAGES } from '../lib/types'
import type { AgentLeadOverview, LeadStage } from '../lib/types'
import type { useUrlState } from '../lib/useUrlState'

/** The leads still being worked: not issued, not lost. */
const OPEN_STAGES: readonly LeadStage[] = LEAD_STAGES.filter((stage) => stage !== 'ISSUED' && stage !== 'LOST')
/** How the URL names the row of unassigned leads, as the list's assignee filter does. */
const UNASSIGNED = 'NONE'
const PANEL_PAGE_SIZE = 20

const keyOf = (row: AgentLeadOverview) => row.agentCode ?? UNASSIGNED
const openCount = (row: AgentLeadOverview) => OPEN_STAGES.reduce((sum, stage) => sum + row.stages[stage], 0)
const nameOf = (row: AgentLeadOverview) => (row.agentCode ? (row.name ?? row.agentCode) : t('leads.unassigned'))

/**
 * Decided 10/12/2026 (owner): how far each agent has worked their leads, beside where the leads
 * stand. "Not contacted" and "not reported" are the total less the API's counts.
 */
const WORK: {
  key: string
  label: string
  width: number
  value: (row: AgentLeadOverview) => number
  warn?: boolean
}[] = [
  {
    key: 'newThisMonth',
    label: 'leads.byAgent.newThisMonth',
    width: 130,
    value: (row) => row.newThisMonth,
  },
  {
    key: 'potential',
    label: 'leads.byAgent.potential',
    width: 104,
    value: (row) => row.potential,
  },
  {
    key: 'contacted',
    label: 'leads.byAgent.contacted',
    width: 100,
    value: (row) => row.contacted,
  },
  {
    key: 'notContacted',
    label: 'leads.byAgent.notContacted',
    width: 118,
    value: (row) => row.total - row.contacted,
  },
  {
    key: 'reported',
    label: 'leads.byAgent.reported',
    width: 112,
    value: (row) => row.reported,
  },
  {
    key: 'notReported',
    label: 'leads.byAgent.notReported',
    width: 128,
    value: (row) => row.total - row.reported,
  },
]

/** A count that draws the eye only when it is not zero. */
function Count({ value, warn = false }: { value: number; warn?: boolean }) {
  return <span className={`tabular-nums ${value === 0 ? 'text-ink-meta' : warn ? 'font-medium text-warning' : 'text-ink'}`}>{value}</span>
}

/**
 * Decided 09/12/2026 (owner): the lead list's "Theo nhân viên" tab, for lead managers. A table of
 * every agent with how many leads they hold and where those stand; a row opens, in a dialog, that
 * agent's numbers by stage and the customers they look after, phones masked by the API as in the
 * list (PDP-3). The chosen agent lives in the URL (`agent`), so a reload keeps it. Decided
 * 10/12/2026 (owner): the details open in a dialog, so the table keeps the whole page.
 */
export function LeadAgentOverview({ url }: { url: ReturnType<typeof useUrlState> }) {
  const overview = useQuery(queries.leadsByAgent())
  const rows = overview.data?.items ?? []
  const chosenKey = url.get('agent')
  const chosen = rows.find((row) => keyOf(row) === chosenKey)
  const choose = (row: AgentLeadOverview) => url.set({ agent: keyOf(row), agentPage: null })
  const close = () => url.set({ agent: null, agentPage: null })

  return (
    <Container className="flex flex-col gap-4 pb-4 md:min-h-0 md:flex-1 md:pb-6">
      {/* The list card's frame (ui.tsx Card) */}
      <div className="list-card flex min-w-0 flex-none flex-col rounded-lg border border-band bg-canvas p-3 has-[>.data-grid]:overflow-hidden has-[>.data-grid]:p-0 md:min-h-0 md:flex-1 md:p-4 md:has-[>.data-grid]:p-0">
        {overview.isPending && <Spinner />}
        {overview.isError && <Alert className="m-4">{errorMessage(overview.error)}</Alert>}
        {overview.data && rows.length === 0 && <EmptyState>{t('leads.byAgent.empty')}</EmptyState>}
        {rows.length > 0 && (
          <DataTable<AgentLeadOverview>
            rows={rows}
            rowKey={keyOf}
            minWidth={1440}
            rowClassName={(row) => `cursor-pointer ${keyOf(row) === chosenKey ? 'is-selected' : ''}`}
            onRow={(row) => ({ onClick: () => choose(row) })}
            columns={[
              {
                key: 'agent',
                title: t('leads.byAgent.agent'),
                width: 160,
                fixed: 'left',
                render: (_value, row) => (
                  // The row is clickable; the button gives the keyboard the same way in
                  <button
                    type="button"
                    className="flex w-full min-w-0 cursor-pointer flex-col items-start text-left"
                    onClick={(event) => {
                      // The row's own click would choose it a second time
                      event.stopPropagation()
                      choose(row)
                    }}
                    aria-pressed={keyOf(row) === chosenKey}
                  >
                    <span className={`w-full truncate ${keyOf(row) === chosenKey ? 'font-medium text-primary-deep' : row.agentCode ? 'text-ink' : 'font-medium text-ink'}`} title={nameOf(row)}>
                      {nameOf(row)}
                    </span>
                    {row.agentCode && (
                      <span className="flex items-center gap-1.5 text-caption text-ink-meta tabular-nums">
                        {[row.rank, row.agentCode].filter(Boolean).join(' · ')}
                        {!row.working && <Badge tone="warning">{t('agents.inactive')}</Badge>}
                      </span>
                    )}
                  </button>
                ),
              },
              {
                key: 'total',
                title: t('leads.byAgent.total'),
                width: 72,
                align: 'right',
                render: (_value, row) => <span className="font-medium tabular-nums text-ink">{row.total}</span>,
              },
              ...WORK.map((column) => ({
                key: column.key,
                title: tDynamic(column.label, column.label),
                width: column.width,
                align: 'right' as const,
                render: (_value: unknown, row: AgentLeadOverview) => <Count value={column.value(row)} />,
              })),
              {
                key: 'open',
                title: t('leads.byAgent.open'),
                width: 138,
                align: 'right',
                render: (_value, row) => <Count value={openCount(row)} />,
              },
              {
                key: 'issued',
                title: t('leads.byAgent.issued'),
                width: 100,
                align: 'right',
                render: (_value, row) => <Count value={row.stages.ISSUED} />,
              },
              {
                key: 'lost',
                title: t('leads.byAgent.lost'),
                width: 88,
                align: 'right',
                render: (_value, row) => <Count value={row.stages.LOST} />,
              },
              {
                key: 'overdue',
                title: t('leads.byAgent.overdue'),
                width: 88,
                align: 'right',
                render: (_value, row) => <Count value={row.overdue} warn />,
              },
              {
                key: 'unseen',
                title: t('leads.byAgent.unseen'),
                width: 100,
                align: 'right',
                render: (_value, row) => <Count value={row.unseen} />,
              },
            ]}
          />
        )}
      </div>

      <Dialog title={chosen ? nameOf(chosen) : ''} description={chosen?.agentCode ? [chosen.rank, chosen.agentCode].filter(Boolean).join(' · ') : undefined} size="2xl" open={!!chosen} onClose={close}>
        {chosen && <AgentLeads key={keyOf(chosen)} row={chosen} url={url} onClose={close} />}
      </Dialog>
    </Container>
  )
}

/** The dialog's content: one agent's numbers by stage and the customers they look after. */
function AgentLeads({ row, url, onClose }: { row: AgentLeadOverview; url: ReturnType<typeof useUrlState>; onClose: () => void }) {
  const catalogue = useLeadOptions()
  const page = Math.max(1, Number(url.get('agentPage')) || 1)
  const params = { page, pageSize: PANEL_PAGE_SIZE, assignee: keyOf(row) }
  const leads = useQuery(queries.leads(params))
  const items = leads.data?.items ?? []
  return (
    <>
      {/* Decided 10/12/2026 (owner): numbers on the left, the customers on the right, each scrolling on its own */}
      <DialogBody className="flex flex-col px-0 pt-0 md:grid md:grid-cols-[22rem_minmax(0,1fr)] md:grid-rows-[minmax(0,1fr)] md:overflow-hidden">
        {/* Decided 10/12/2026 (owner): both headings stay in view, side by side, while their column scrolls */}
        <div className="flex flex-col border-b border-band md:min-h-0 md:border-r md:border-b-0">
          <h3 id="by-agent-overview" className="mb-0 flex flex-none items-baseline gap-2 px-6 pt-4 pb-2 text-caption font-medium text-ink">
            {t('leads.byAgent.overviewTitle')}
          </h3>
          <div className="md:min-h-0 md:overflow-y-auto">
            <section aria-labelledby="by-agent-overview" className="border-b border-band px-6 pt-1 pb-4">
              <dl className="grid grid-cols-3 gap-x-2 gap-y-3 text-caption">
                <div>
                  <dt className="text-ink-meta">{t('leads.byAgent.total')}</dt>
                  <dd className="text-subhead tabular-nums text-ink">{row.total}</dd>
                </div>
                {WORK.map((item) => (
                  // Labels may wrap; the numbers of a row stay on one line
                  <div key={item.key} className="flex flex-col justify-end">
                    <dt className="leading-tight text-ink-meta">{tDynamic(item.label, item.label)}</dt>
                    <dd className="text-subhead tabular-nums text-ink">{item.value(row)}</dd>
                  </div>
                ))}
                <div>
                  <dt className="text-ink-meta">{t('leads.byAgent.overdue')}</dt>
                  <dd className={`text-subhead tabular-nums ${row.overdue > 0 ? 'text-warning' : 'text-ink'}`}>{row.overdue}</dd>
                </div>
                <div>
                  <dt className="text-ink-meta">{t('leads.byAgent.unseen')}</dt>
                  <dd className="text-subhead tabular-nums text-ink">{row.unseen}</dd>
                </div>
              </dl>
            </section>

            <section aria-labelledby="by-agent-stages" className="px-6 py-4">
              <h3 id="by-agent-stages" className="mb-2 text-caption font-medium text-ink">
                {t('leads.byAgent.byStage')}
              </h3>
              <ul className="flex flex-col gap-1.5 text-caption">
                {LEAD_STAGES.map((stage) => (
                  <li key={stage} className="flex items-center gap-3">
                    <span className="w-32 flex-none truncate text-ink-body">{tDynamic(`stage.${stage}`, stage)}</span>
                    {/* A plain bar against the agent's total, so the stages compare at a glance */}
                    <span aria-hidden className="h-1.5 min-w-0 flex-1 rounded-sm bg-band">
                      <span
                        className="block h-full rounded-sm bg-ink-meta"
                        style={{
                          width: `${row.total ? (row.stages[stage] / row.total) * 100 : 0}%`,
                        }}
                      />
                    </span>
                    <span className="w-8 flex-none text-right">
                      <Count value={row.stages[stage]} />
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          </div>
        </div>

        {/* The numbers set the dialog's height; the list scrolls within it, so no gap is left under them */}
        <div className="md:relative">
          <section aria-labelledby="by-agent-customers" className="flex flex-col md:absolute md:inset-0">
            <h3 id="by-agent-customers" className="mb-0 flex flex-none items-baseline gap-2 px-6 pt-4 pb-2 text-caption font-medium text-ink">
              {t('leads.byAgent.customers')}
              {leads.data && <span className="font-normal tabular-nums text-ink-meta">{leads.data.total}</span>}
            </h3>
            {/* Decided 10/12/2026 (owner): the list runs the full width of its column, edge to edge */}
            <div className="border-t border-band md:min-h-0 md:flex-1 md:overflow-y-auto">
              {leads.isPending && <Spinner />}
              {leads.isError && (
                <div className="px-6 py-3">
                  <Alert>{errorMessage(leads.error)}</Alert>
                </div>
              )}
              {leads.data && items.length === 0 && <p className="px-6 py-3 text-caption text-ink-meta">{t('leads.byAgent.noCustomers')}</p>}
              {items.length > 0 && (
                <ul className="divide-y divide-band border-b border-band">
                  {items.map((lead) => (
                    <li key={lead.id} className="flex flex-col gap-1 px-6 py-3 text-caption">
                      <span className="flex items-center gap-2">
                        <Link to={`/leads/${lead.id}`} className="min-w-0 flex-1 truncate font-medium text-primary hover:underline">
                          {lead.fullName}
                        </Link>
                        <Badge tone="muted">{tDynamic(`stage.${lead.stage}`, lead.stage)}</Badge>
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
                        <span className={lead.lastContactAt ? '' : 'text-warning'}>
                          {lead.lastContactAt
                            ? t('leads.byAgent.lastContact', {
                                date: formatDate(lead.lastContactAt),
                              })
                            : t('leads.byAgent.neverContacted')}
                        </span>
                        <span className="ml-auto">
                          {t('leads.byAgent.updated', {
                            date: formatDate(lead.updatedAt),
                          })}
                        </span>
                      </span>
                      {lead.progressNote?.trim() ? (
                        <p className="line-clamp-2 text-ink-body" title={lead.progressNote}>
                          <span className="text-ink-meta">{t('leads.file.progress')}: </span>
                          {lead.progressNote}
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
        <Button
          variant="ghost"
          onClick={() =>
            url.set(
              {
                tab: 'all',
                assignee: keyOf(row),
                agent: null,
                agentPage: null,
                page: null,
              },
              { push: true },
            )
          }
        >
          {t('leads.byAgent.openList')}
        </Button>
        <Button onClick={onClose}>{t('common.close')}</Button>
      </DialogFooter>
    </>
  )
}
