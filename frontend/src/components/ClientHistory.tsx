import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { useMe } from '../auth/useMe'
import { formatDateTime, formatVnd, t, tDynamic } from '../i18n'
import { showDate } from '../lib/leadLabels'
import { canReadImports } from '../lib/nav'
import { queries } from '../lib/queries'
import { useUrlState } from '../lib/useUrlState'
import type { ClientChange, ClientDetail } from '../lib/types'
import { DataTable } from './DataTable'
import { EmptyState, Pagination } from './ui'

/** Which record a change belongs to, in words; a product line names its insured person when known, never their id. */
function recordLabel(change: ClientChange, clientNames: Readonly<Record<string, string>>): string {
  if (change.entity === 'client') return t('history.client')
  // "policyNo/productCode/insuredClientId" for a product line
  const [policyNo, productCode, insuredClientId] = change.entityKey.split('/')
  if (change.entity !== 'policy_product') return t('history.policy', { no: policyNo })
  const insured = insuredClientId ? clientNames[insuredClientId] : undefined
  return [t('history.product', { no: policyNo, code: productCode }), insured].filter(Boolean).join(' · ')
}

/** Fields that only hold an internal id; the row next to them names the same thing in words. */
const HIDDEN_FIELDS = ['insuredClientId']

/** A stored value as people read it: dates, yes / no, money and agent shares written out. */
function valueText(field: string, value: string | null, productNames: ReadonlyMap<string, string>): string {
  if (value === null || value === '') return t('history.blank')
  if (value === 'true') return t('common.yes')
  if (value === 'false') return t('common.no')
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return showDate(value) ?? value
  if (/^\d{4}-\d{2}-\d{2}T/.test(value)) return formatDateTime(value)
  if (field.endsWith('Vnd') && /^\d+$/.test(value)) return formatVnd(Number(value))
  // "CODE:insured:sum;…": each product line by its catalogue name, never its code
  if (field === 'products')
    return value
      .split(';')
      .map((part) => {
        const [code, insured, sum] = part.split(':')
        return [productNames.get(code) ?? code, insured, sum && /^\d+$/.test(sum) && sum !== '0' ? formatVnd(Number(sum)) : null].filter(Boolean).join(' · ')
      })
      .join('; ')
  // IMP-21: "9000001:60;9000003:40"
  if (field === 'agents')
    return value
      .split(';')
      .map((part) => {
        const [code, share] = part.split(':')
        return share ? `${code} (${share}%)` : code
      })
      .join(', ')
  return value
}

/** CUS-15 "Lịch sử": what files and people changed on the client and its policies. */
export function ClientHistory({ detail }: { detail: ClientDetail }) {
  const { data: me } = useMe()
  const url = useUrlState()
  const catalogue = useQuery(queries.products())
  const productNames = new Map((catalogue.data?.items ?? []).map((product) => [product.productCode, product.productName]))
  const canOpenImports = !!me && canReadImports(me)
  const changes = detail.history.filter((change) => !HIDDEN_FIELDS.includes(change.field))
  // Decided 29/11/2026: the list table of the app, its pager in the same frame (pages kept in the URL)
  const pageSize = [10, 25, 50].includes(Number(url.get('hsize'))) ? Number(url.get('hsize')) : 25
  const pages = Math.max(1, Math.ceil(changes.length / pageSize))
  const page = Math.min(Math.max(1, Number(url.get('hpage')) || 1), pages)
  const shown = changes.slice((page - 1) * pageSize, page * pageSize)
  if (changes.length === 0) return <EmptyState>{t('history.empty')}</EmptyState>
  return (
    <>
      <p className="mb-3 text-caption text-ink-meta">{t('history.help')}</p>
      <div className="list-card flex flex-col overflow-hidden rounded-lg border border-band bg-canvas">
      <DataTable<ClientChange>
        rows={shown}
        rowKey="id"
        minWidth={1000}
        fill={false}
        columns={[
          { key: 'when', title: t('history.when'), width: 130, className: 'whitespace-nowrap text-ink-meta', render: (_value, change) => formatDateTime(change.changedAt) },
          {
            key: 'record',
            title: t('history.record'),
            width: 150,
            ellipsis: true,
            className: 'tabular-nums',
            render: (_value, change) => <span title={recordLabel(change, detail.clientNames)}>{recordLabel(change, detail.clientNames)}</span>,
          },
          { key: 'field', title: t('history.field'), width: 170, className: 'break-words', render: (_value, change) => tDynamic(`recordField.${change.field}`, change.field) },
          // Values wrap rather than hide, since the change is what the row is about
          {
            key: 'change',
            title: t('history.change'),
            width: 260,
            className: 'break-words',
            render: (_value, change) => (
              <>
                <span className="text-ink-meta">{valueText(change.field, change.oldValue, productNames)}</span> → {valueText(change.field, change.newValue, productNames)}
              </>
            ),
          },
          {
            key: 'source',
            title: t('history.source'),
            width: 150,
            ellipsis: true,
            render: (_value, change) => (
              <span title={change.fileName ?? undefined}>
                {change.importId ? (
                  canOpenImports ? (
                    <Link to={`/imports/${change.importId}`} className="text-primary hover:underline">
                      {change.fileName ?? change.importId}
                    </Link>
                  ) : (
                    change.fileName
                  )
                ) : (
                  <span className="text-ink-meta">{t('history.byHand')}</span>
                )}
              </span>
            ),
          },
          { key: 'by', title: t('history.by'), width: 140, ellipsis: true, render: (_value, change) => detail.userNames[change.changedBy] ?? '-' },
        ]}
      />
      <Pagination page={page} pageSize={pageSize} total={changes.length} onPage={(next) => url.set({ hpage: next === 1 ? null : next }, { push: true })} onPageSize={(size) => url.set({ hsize: size === 25 ? null : size, hpage: null })} />
      </div>
    </>
  )
}
