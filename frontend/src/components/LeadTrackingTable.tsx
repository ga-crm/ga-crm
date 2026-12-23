import { DataTable } from './DataTable'
import type { DataColumns, PinnedRow, SortOrder } from './DataTable'
import { Badge, Button, FilterBand, FilterField, Select } from './ui'
import type { ReactNode } from 'react'
import { t } from '../i18n'
import { CELL_FRAME, SORTER_WIDTH, fitColumn, titleWidth } from '../lib/columnWidth'
import type { LeadTracking, LeadTrackingRow } from '../lib/types'
import { TOTAL_ROW, trackingSortOptions } from '../lib/leadTracking'

/** The sheet's own row of totals. */
const ALL = TOTAL_ROW
/** How the URL names the row of unassigned leads, as the list's assignee filter does. */
export const UNASSIGNED = 'NONE'
/** A count column is never narrower than its numbers need. */
const MIN_COUNT_WIDTH = 72

/**
 * Decided 15/12/2026 (owner): a count column is as wide as its title needs, a short title on one line
 * and a long one on two, so the short numbers do not sit in wide empty cells.
 */
const widthOf = (title: string) => Math.max(MIN_COUNT_WIDTH, titleWidth(title) + CELL_FRAME + SORTER_WIDTH)

type Row = LeadTrackingRow & { key: string }

/** The column the sheet is sorted by, named by its key (`agent`, `total`, `interest:LIFE`...). */
export interface TrackingSort {
  key: string | null
  order: SortOrder
}

/** A row's value in a column, to sort by: the agent's name, or a count. */
function valueOf(row: Row, key: string): number | string {
  if (key === 'agent') return row.key === UNASSIGNED ? '' : (row.name ?? row.agentCode ?? '')
  const [group, code] = key.split(':')
  if (code !== undefined) {
    const counts = group === 'interest' ? row.interests : group === 'care' ? row.careStatuses : row.sources
    return counts[code] ?? 0
  }
  const value = (row as unknown as Record<string, unknown>)[key]
  return typeof value === 'number' ? value : 0
}

/**
 * Decided 15/12/2026 (owner): any column sorts the agents, on the page since it holds every one.
 * Equal values keep the API's order (most leads first). The totals and the unassigned are pinned below.
 */
function sortRows(rows: readonly Row[], sort: TrackingSort): Row[] {
  const { key, order } = sort
  if (!key || !order) return [...rows]
  const sign = order === 'asc' ? 1 : -1
  return [...rows].sort((a, b) => {
    const left = valueOf(a, key)
    const right = valueOf(b, key)
    return sign * (typeof left === 'string' || typeof right === 'string' ? String(left).localeCompare(String(right), 'vi') : left - right)
  })
}

/** Every column's key, for the table's sorting: the leaves under the groups too. */
const keysOf = (columns: DataColumns<Row>): string[] => columns.flatMap((column) => ('children' in column && column.children ? keysOf(column.children) : [String(column.key)]))

/** A count, muted when zero, as the sheet's empty cells read. */
function Count({ value, warn = false, strong = false }: { value: number; warn?: boolean; strong?: boolean }) {
  // In a filled cell the count takes the cell's colour; the pinned rows keep the amber text
  return <span className={`tabular-nums ${value === 0 ? 'text-ink-meta' : warn ? 'font-medium text-warning [td.cell-tone_&]:text-inherit' : strong ? 'font-medium text-ink' : 'text-ink'}`}>{value}</span>
}

/** How a count opens its leads: the row's key and the column's. */
type Pick = (key: string, column?: string) => void

/**
 * A column that counts one thing of a row. Decided 17/12/2026 (owner): a count that is not zero opens
 * the leads behind it, the agent's (or all of them on the totals) by the column's condition.
 */
const count = (key: string, title: string, value: (row: Row) => number, pick: Pick, chosen: { row: string | null; column: string }, options: { warn?: boolean } = {}) => ({
  key,
  title,
  width: widthOf(title),
  align: 'right' as const,
  // Decided 16/12/2026 (owner, table layout B): a count that needs someone (late contact) fills red
  onCell: (row: Row) => ({
    className: [options.warn && value(row) > 0 ? 'cell-tone cell-tone-red is-strong' : '', row.key === chosen.row && key === (chosen.column || 'total') ? 'is-chosen-cell' : ''].filter(Boolean).join(' ') || undefined,
  }),
  render: (_value: unknown, row: Row) =>
    value(row) > 0 ? (
      <button
        type="button"
        className="tracking-count -my-1 inline-flex min-h-7 cursor-pointer items-center justify-end rounded-sm px-1.5 hover:bg-band-blue hover:text-primary hover:underline"
        aria-label={t('leads.tracking.openCount', { column: title, count: value(row) })}
        onClick={(event) => {
          // The row's own click would open the agent's whole list instead
          event.stopPropagation()
          pick(row.key, key === 'total' ? undefined : key)
        }}
      >
        <Count value={value(row)} warn={options.warn} strong={row.key === ALL} />
      </button>
    ) : (
      <Count value={0} />
    ),
})

/** The sheet's columns: the agent, the work done, then the three groups as the GA's catalogue names them. */
function columnsOf(columns: LeadTracking['columns'], agentColumnWidth: number, chosenKey: string | null, chosenMetric: string, onChoose: Pick): DataColumns<Row> {
  const chosen = { row: chosenKey, column: chosenMetric }
  const counted = (key: string, title: string, value: (row: Row) => number, options: { warn?: boolean } = {}) => count(key, title, value, onChoose, chosen, options)
  return [
    {
      key: 'agent',
      title: t('leads.tracking.agent'),
      width: agentColumnWidth,
      fixed: 'left',
      render: (_value, row) =>
        row.key === ALL ? (
          <span className="font-medium text-ink">{t('leads.tracking.all')}</span>
        ) : (
          // The row is clickable; the button gives the keyboard the same way in
          <button
            type="button"
            className="flex w-full min-w-0 cursor-pointer flex-col items-start text-left"
            onClick={(event) => {
              // The row's own click would choose it a second time
              event.stopPropagation()
              onChoose(row.key)
            }}
            aria-pressed={row.key === chosenKey}
          >
            {row.key === UNASSIGNED ? (
              <span className={`font-medium ${row.key === chosenKey ? 'text-primary-deep' : 'text-ink'}`}>{t('leads.unassigned')}</span>
            ) : (
              <>
                <span className={`w-full whitespace-nowrap ${row.key === chosenKey ? 'font-medium text-primary-deep' : 'text-ink'}`}>
                  {row.name ?? row.agentCode}
                </span>
                <span className="flex items-center gap-1.5 text-caption text-ink-meta tabular-nums">
                  {[row.rank, row.agentCode].filter(Boolean).join(' · ')}
                  {!row.working && <Badge tone="warning">{t('agents.inactive')}</Badge>}
                </span>
              </>
            )}
          </button>
        ),
    },
    counted('total', t('leads.tracking.total'), (row) => row.total),
    // Decided 15/12/2026 (owner): new today and this week, beside this month
    counted('newToday', t('leads.tracking.newToday'), (row) => row.newToday),
    counted('newThisWeek', t('leads.tracking.newThisWeek'), (row) => row.newThisWeek),
    counted('newThisMonth', t('leads.tracking.newThisMonth'), (row) => row.newThisMonth),
    counted('contacted', t('leads.tracking.contacted'), (row) => row.contacted),
    counted('lateContact', t('leads.tracking.lateContact'), (row) => row.lateContact, { warn: true }),
    // Decided 22/12/2026 (owner): past the promised day with no care logged since
    counted('nextMissed', t('leads.tracking.nextMissed'), (row) => row.nextMissed, { warn: true }),
    {
      key: 'interests',
      title: <span className="whitespace-nowrap">{t('leads.tracking.interests')}</span>,
      children: columns.interests.map((item) => counted(`interest:${item.code}`, item.label, (row) => row.interests[item.code] ?? 0)),
    },
    {
      key: 'careStatuses',
      title: <span className="whitespace-nowrap">{t('leads.tracking.careStatuses')}</span>,
      children: [
        ...columns.careStatuses.map((item) => counted(`care:${item.code}`, item.label, (row) => row.careStatuses[item.code] ?? 0)),
      ],
    },
    {
      key: 'sources',
      title: <span className="whitespace-nowrap">{t('leads.tracking.sources')}</span>,
      children: [
        ...columns.sources.map((item) => counted(`source:${item.code}`, item.label, (row) => row.sources[item.code] ?? 0)),
        counted('otherSource', t('leads.tracking.otherSource'), (row) => row.otherSource),
      ],
    },
  ]
}

/**
 * Decided 13/12/2026 (owner): the "Báo cáo lead" screen (a tab of the lead list until 15/12/2026)
 * laid out as the GA's "Theo dõi lead theo nhân viên" sheet: every working agent, then the leads nobody holds and the GA's
 * totals, fixed at the bottom (15/12/2026); the work done, then the leads by interest, care status and source as the GA's catalogue
 * names them. A row other than the totals opens that agent (`onChoose`). Counts only (PDP-3).
 */
export function LeadTrackingTable({
  data,
  chosenKey,
  chosenMetric = '',
  onChoose,
  sort,
  onSort,
}: {
  data: LeadTracking
  chosenKey: string | null
  /** Decided 17/12/2026: the count whose leads the dialog shows, marked on the sheet. */
  chosenMetric?: string
  onChoose: Pick
  sort: TrackingSort
  onSort: (sort: TrackingSort) => void
}) {
  const names = data.items.map((item) => item.name ?? item.agentCode ?? '')
  // Decided 15/12/2026 (owner): every agent's name whole, on one line
  const columns = columnsOf(data.columns, fitColumn(names, { min: 190, extra: SORTER_WIDTH }), chosenKey, chosenMetric, onChoose)
  const keys = keysOf(columns)
  // A key from an old link that is no longer a column sorts nothing
  const active: TrackingSort = sort.key && keys.includes(sort.key) ? sort : { key: null, order: null }
  const all = data.items.map((item) => ({ ...item, key: item.agentCode ?? UNASSIGNED }))
  const unassigned = all.find((row) => row.key === UNASSIGNED)
  const rows = sortRows(
    all.filter((row) => row.key !== UNASSIGNED),
    active,
  )
  // Decided 15/12/2026 (owner): the GA's totals and the leads nobody holds close the sheet, fixed at the bottom
  const pinned: PinnedRow<Row>[] = [
    ...(unassigned ? [{ row: unassigned, tone: 'attention' as const, onClick: () => onChoose(UNASSIGNED), selected: chosenKey === UNASSIGNED }] : []),
    { row: { ...data.total, key: ALL }, tone: 'total' },
  ]
  // The table scrolls sideways from the width its columns need
  const leaves = columns.flatMap((column) => ('children' in column && column.children ? column.children : [column]))
  const minWidth = leaves.reduce((sum, column) => sum + (typeof column.width === 'number' ? column.width : 0), 0)
  return (
    <DataTable<Row>
      rows={rows}
      rowKey="key"
      minWidth={minWidth}
      pinned={pinned}
      sort={{ key: active.key ?? '', order: active.order, keys, onChange: (order, key) => onSort({ key: order ? key : null, order }) }}
      rowClassName={(row) => `cursor-pointer ${row.key === chosenKey ? 'is-selected' : ''}`}
      onRow={(row) => ({ onClick: () => onChoose(row.key) })}
      columns={columns}
    />
  )
}

/**
 * Decided 15/12/2026 (owner): a sort bar above the sheet, since the arrows in the headers are easy to
 * miss. It reads and writes the same sort as the headers do.
 */
export function TrackingSortBar({ columns, sort, onSort, children }: { columns: LeadTracking['columns'] | undefined; sort: TrackingSort; onSort: (sort: TrackingSort) => void; /** Decided 15/12/2026: the date filter, first in the band */ children?: ReactNode }) {
  return (
    <FilterBand className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
      {children}
      <FilterField label={t('leads.tracking.sortBy')} className="sm:w-72 sm:flex-none">
        <Select value={sort.key ?? ''} onChange={(event) => onSort(event.target.value ? { key: event.target.value, order: sort.order ?? 'desc' } : { key: null, order: null })}>
          <option value="">{t('leads.tracking.sortDefault')}</option>
          {(columns ? trackingSortOptions(columns) : []).map(({ group, options }) => {
            const items = options.map((option) => (
              <option key={option.key} value={option.key}>
                {option.label}
              </option>
            ))
            return group ? (
              <optgroup key={group} label={group}>
                {items}
              </optgroup>
            ) : (
              items
            )
          })}
        </Select>
      </FilterField>
      {/* Decided 15/12/2026 (owner): no order buttons; a chosen column sorts high to low, its header turns it */}
      {sort.key && (
        <Button variant="ghost" className="flex-none whitespace-nowrap" onClick={() => onSort({ key: null, order: null })}>
          {t('leads.tracking.sortClear')}
        </Button>
      )}
    </FilterBand>
  )
}
