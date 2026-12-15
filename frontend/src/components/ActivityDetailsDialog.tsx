import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { formatDateTime, t, tDynamic } from '../i18n'
import type { MessageKey } from '../i18n'
import { errorMessage } from '../lib/api'
import { queries } from '../lib/queries'
import type { ActivityDetail } from '../lib/types'
import { DataTable } from './DataTable'
import { Alert, Badge, Dialog, DialogBody, EmptyState, Notice, Spinner } from './ui'
import { fitColumn } from '../lib/columnWidth'
import type { CellTone } from '../lib/cellTones'

export interface ActivityCell {
  /** What the number is: the row and column names. */
  title: string
  agents: string[]
  type?: string
  source?: 'CRM' | 'SUCCESS'
}

/** Whether a row counts, and why not: the same person that day, or a Success status. */
function CountedBadge({ item }: { item: ActivityDetail }) {
  if (item.counted) return <Badge tone="success">{t('reports.detail.counted')}</Badge>
  return <Badge tone="muted">{t(item.excluded === 'duplicate' ? 'reports.detail.duplicate' : 'reports.detail.notApproved')}</Badge>
}

/**
 * Decided 26/11/2026: the activities behind one number of R2, so a manager can check it. A CRM
 * contact opens its lead or client; a Success activity shows its id there, its approval status and
 * what it says, to look it up on Success (where posts and check-ins are proved).
 */
function Details({ cell, from, to }: { cell: ActivityCell; from: string; to: string }) {
  const details = useQuery(queries.activityDetails({ from, to, agents: cell.agents.join(','), ...(cell.type ? { type: cell.type } : {}), ...(cell.source ? { source: cell.source } : {}) }))
  if (details.isPending) return <Spinner />
  if (details.isError) return <Alert>{errorMessage(details.error)}</Alert>
  const { items, counted, total, truncated } = details.data
  if (items.length === 0) return <EmptyState>{t('reports.detail.empty')}</EmptyState>
  return (
    <>
      <p className="mb-2 text-caption text-ink-meta">{t('reports.detail.summary', { counted, total })}</p>
      {truncated && <Notice>{t('reports.detail.truncated', { shown: items.length })}</Notice>}
      <DataTable<ActivityDetail>
        className="mb-4"
        rows={items}
        rowKey={(item) => `${item.source}-${item.ref}`}
        minWidth={760}
        fill={false}
        columns={[
          { key: 'when', title: t('reports.detail.when'), width: 128, className: 'tabular-nums', render: (_value, item) => formatDateTime(item.at) },
          {
            key: 'agent',
            title: t('reports.detail.agent'),
            // Decided 15/12/2026 (owner): an agent's name whole, on one line
            width: fitColumn(items.map((item) => item.agentName ?? item.agentCode), { min: 120 }),
            className: 'whitespace-nowrap',
            render: (_value, item) => item.agentName ?? item.agentCode,
          },
          {
            key: 'kind',
            title: t('reports.detail.kind'),
            width: 96,
            // Decided 16/12/2026 (owner, table layout B): a hue per kind of activity
            onCell: (item) => ({ className: `cell-tone cell-tone-${KIND_TONES[item.type] ?? 'gray'}` }),
            render: (_value, item) => (
              <>
                <span className="block truncate">{t(`reports.col.${item.type}` as MessageKey)}</span>
                <span className="block text-ink-meta">{t(item.source === 'CRM' ? 'reports.detail.fromCrm' : 'reports.detail.fromSuccess')}</span>
              </>
            ),
          },
          {
            key: 'what',
            title: t('reports.detail.what'),
            width: 266,
            className: 'min-w-0',
            render: (_value, item) => (
              <>
                {item.leadId ? (
                  <Link to={`/leads/${item.leadId}`} className="text-primary hover:underline">
                    {item.person ?? t('reports.detail.openLead')}
                  </Link>
                ) : item.clientId ? (
                  <Link to={`/clients/${item.clientId}`} className="text-primary hover:underline">
                    {item.person ?? t('reports.detail.openClient')}
                  </Link>
                ) : (
                  item.person && <span>{item.person}</span>
                )}
                {item.text && (
                  <span className="block truncate text-ink-body" title={item.text}>
                    {item.text}
                  </span>
                )}
                {item.location && <span className="block truncate text-ink-meta">{t('reports.detail.location', { place: item.location })}</span>}
                {/* The id to look the activity up on Success, with its approval status there */}
                {item.source === 'SUCCESS' && (
                  <span className="block text-ink-meta">
                    {t('reports.detail.successRef', { id: item.ref, status: tDynamic(`reports.successStatus.${item.status}`, item.status ?? '') })}
                  </span>
                )}
              </>
            ),
          },
          { key: 'counts', title: t('reports.detail.counts'), width: 120, render: (_value, item) => <CountedBadge item={item} /> },
        ]}
      />
    </>
  )
}

/** Decided 16/12/2026 (owner, table layout B): the fill of each kind of activity in the list. */
const KIND_TONES: Record<string, CellTone> = { CALL: 'blue', ZALO: 'teal', MEETING: 'violet', SEMINAR: 'amber', COMMENT: 'orange', NOTE: 'green' }

export function ActivityDetailsDialog({ cell, from, to, onClose }: { cell: ActivityCell | null; from: string; to: string; onClose: () => void }) {
  return (
    <Dialog size="xl" title={cell?.title ?? ''} open={!!cell} onClose={onClose}>
      <DialogBody className="pb-4">{cell && <Details cell={cell} from={from} to={to} />}</DialogBody>
    </Dialog>
  )
}
