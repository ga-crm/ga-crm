import { DataTable } from './DataTable'
import type { DataColumns } from './DataTable'
import { Badge } from './ui'
import { t } from '../i18n'
import type { LeadTracking, LeadTrackingRow } from '../lib/types'

/** The sheet's own first row: the whole GA. */
const ALL = 'ALL'
/** How the URL names the row of unassigned leads, as the list's assignee filter does. */
export const UNASSIGNED = 'NONE'
const AGENT_WIDTH = 190
/** A count column is never narrower than its numbers need. */
const MIN_COUNT_WIDTH = 72
/** The header cell's padding (16 px a side) and rule, around its label. */
const HEADER_FRAME = 40

let canvas: HTMLCanvasElement | undefined
/**
 * Decided 13/12/2026 (owner): each column is as wide as its label, so the header reads on one line as
 * in the GA's sheet instead of folding into a tall column. Measured in the header's font (500 14px).
 */
function labelWidth(label: string): number {
  canvas ??= document.createElement('canvas')
  const context = canvas.getContext('2d')
  if (!context) return label.length * 8
  context.font = `500 14px ${getComputedStyle(document.body).fontFamily}`
  return Math.ceil(context.measureText(label).width)
}
const widthOf = (label: string) => Math.max(MIN_COUNT_WIDTH, labelWidth(label) + HEADER_FRAME)

type Row = LeadTrackingRow & { key: string }

/** A count, muted when zero, as the sheet's empty cells read. */
function Count({ value, warn = false, strong = false }: { value: number; warn?: boolean; strong?: boolean }) {
  return <span className={`tabular-nums ${value === 0 ? 'text-ink-meta' : warn ? 'font-medium text-warning' : strong ? 'font-medium text-ink' : 'text-ink'}`}>{value}</span>
}

/** A column that counts one thing of a row. */
const count = (key: string, title: string, value: (row: Row) => number, options: { warn?: boolean } = {}) => ({
  key,
  title: <span className="whitespace-nowrap">{title}</span>,
  width: widthOf(title),
  align: 'right' as const,
  render: (_value: unknown, row: Row) => <Count value={value(row)} warn={options.warn} strong={row.key === ALL} />,
})

/** The sheet's columns: the agent, the work done, then the three groups as the GA's catalogue names them. */
function columnsOf(columns: LeadTracking['columns'], chosenKey: string | null, onChoose: (key: string) => void): DataColumns<Row> {
  return [
    {
      key: 'agent',
      title: t('leads.tracking.agent'),
      width: AGENT_WIDTH,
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
                <span className={`w-full truncate ${row.key === chosenKey ? 'font-medium text-primary-deep' : 'text-ink'}`} title={row.name ?? row.agentCode ?? ''}>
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
    count('total', t('leads.tracking.total'), (row) => row.total),
    count('newThisMonth', t('leads.tracking.newThisMonth'), (row) => row.newThisMonth),
    count('contacted', t('leads.tracking.contacted'), (row) => row.contacted),
    count('lateContact', t('leads.tracking.lateContact'), (row) => row.lateContact, { warn: true }),
    {
      key: 'interests',
      title: <span className="whitespace-nowrap">{t('leads.tracking.interests')}</span>,
      children: columns.interests.map((item) => count(`interest:${item.code}`, item.label, (row) => row.interests[item.code] ?? 0)),
    },
    {
      key: 'careStatuses',
      title: <span className="whitespace-nowrap">{t('leads.tracking.careStatuses')}</span>,
      children: [
        ...columns.careStatuses.map((item) => count(`care:${item.code}`, item.label, (row) => row.careStatuses[item.code] ?? 0)),
        count('caringPotential', t('leads.tracking.caringPotential'), (row) => row.caringPotential),
      ],
    },
    {
      key: 'sources',
      title: <span className="whitespace-nowrap">{t('leads.tracking.sources')}</span>,
      children: [
        ...columns.sources.map((item) => count(`source:${item.code}`, item.label, (row) => row.sources[item.code] ?? 0)),
        count('otherSource', t('leads.tracking.otherSource'), (row) => row.otherSource),
      ],
    },
  ]
}

/**
 * Decided 13/12/2026 (owner): the lead list's "Theo nhân viên" tab laid out as the GA's "Theo dõi
 * lead theo nhân viên" sheet: the GA's totals first, then the leads nobody holds, then every working
 * agent; the work done, then the leads by interest, care status and source as the GA's catalogue
 * names them. A row other than the totals opens that agent (`onChoose`). Counts only (PDP-3).
 */
export function LeadTrackingTable({ data, chosenKey, onChoose }: { data: LeadTracking; chosenKey: string | null; onChoose: (key: string) => void }) {
  const rows: Row[] = [{ ...data.total, key: ALL }, ...data.items.map((item) => ({ ...item, key: item.agentCode ?? UNASSIGNED }))]
  const columns = columnsOf(data.columns, chosenKey, onChoose)
  // The table scrolls sideways from the width its columns need
  const leaves = columns.flatMap((column) => ('children' in column && column.children ? column.children : [column]))
  const minWidth = leaves.reduce((sum, column) => sum + (typeof column.width === 'number' ? column.width : 0), 0)
  return (
    <DataTable<Row>
      rows={rows}
      rowKey="key"
      minWidth={minWidth}
      rowClassName={(row) => (row.key === ALL ? '' : `cursor-pointer ${row.key === chosenKey ? 'is-selected' : ''}`)}
      onRow={(row) => ({ onClick: () => row.key !== ALL && onChoose(row.key) })}
      columns={columns}
    />
  )
}
