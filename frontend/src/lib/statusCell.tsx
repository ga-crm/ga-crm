import { CircleAlert, CircleCheck, CircleOff, CircleX, Clock, Hourglass } from 'lucide-react'
import type { ReactNode, TdHTMLAttributes } from 'react'
import type { CellStatus, CellTone } from './cellTones'
import { StatusText } from '../components/StatusCell'
import { NotSet } from '../components/ui'
import type { BadgeTone } from '../components/ui'
import { formatVnd, t, tDynamic } from '../i18n'
import { normalizeName } from './agentTree'
import type { LeadStage } from './types'

export type { CellStatus, CellTone } from './cellTones'

/** The badge tones of the kit, as cell tones, for statuses that already name a badge tone. */
const CELL_OF_BADGE: Record<BadgeTone, CellTone> = {
  info: 'blue',
  muted: 'gray',
  success: 'green',
  warning: 'amber',
  danger: 'red',
  notable: 'violet',
}

/** A status from a badge tone, for the many lists whose statuses map to one. */
export const badgeStatus = (tone: BadgeTone, label: ReactNode, extra: Partial<CellStatus> = {}): CellStatus => ({ tone: CELL_OF_BADGE[tone], label, ...extra })

/**
 * The parts of a `DataTable` column that fill a status cell: spread into the column. A row with no
 * status shows `otherwise` (the "not set" tag by default) on a white cell.
 */
export function statusCell<T>(
  statusOf: (row: T) => CellStatus | null | undefined,
  otherwise: (row: T) => ReactNode = () => <NotSet tag />,
  /** Other attributes of the cell, such as the row span of a grouped table. */
  cell?: (row: T) => TdHTMLAttributes<HTMLTableCellElement>,
) {
  return {
    onCell: (row: T) => {
      const status = statusOf(row)
      return { ...cell?.(row), className: status ? `cell-tone cell-tone-${status.tone}${status.strong ? ' is-strong' : ''}` : undefined }
    },
    render: (_value: unknown, row: T) => {
      const status = statusOf(row)
      return status ? <StatusText status={status} /> : otherwise(row)
    },
  }
}

/** Decided 16/12/2026 (owner, table layout B): a product's status filling its table cell. */
export const productStatusCell = <T,>(of: (row: T) => { status: string | null; active: boolean }) =>
  statusCell<T>(
    (row) => {
      const { status, active } = of(row)
      return policyStatus(status, active)
    },
    () => <NotSet />,
  )

/**
 * Decided 16/12/2026 (owner, table layout B): a policy or product status as Success writes it. In force
 * is the usual state (green text, white cell); lapsed, cancelled or ended fills red; matured violet;
 * anything else amber, to be looked at. `active` is the server's own reading when it sends one.
 */
export function policyStatus(status: string | null | undefined, active?: boolean): CellStatus | null {
  if (!status) return null
  const key = normalizeName(status)
  if (active ?? key === 'DANG HIEU LUC') return { tone: 'ok', label: status, icon: CircleCheck }
  if (/\b(MAT HIEU LUC|HUY|CHAM DUT|TU CHOI|THANH LY)\b/.test(key)) return { tone: 'red', label: status, icon: CircleOff, strong: true }
  if (/DAO HAN|HET HAN/.test(key)) return { tone: 'violet', label: status, icon: Hourglass }
  return { tone: 'amber', label: status, icon: CircleAlert }
}

/** An application (HSYCBH) status from Success: issued green, refused or cancelled red, otherwise still in progress. */
export function applicationStatus(status: string | null | undefined): CellStatus | null {
  if (!status) return null
  const key = normalizeName(status)
  if (/HUY|TU CHOI|TRA VE|HOAN/.test(key)) return { tone: 'red', label: status, icon: CircleX, strong: true }
  if (/PHAT HANH|HIEU LUC|CHAP THUAN/.test(key)) return { tone: 'green', label: status, icon: CircleCheck, strong: true }
  return { tone: 'blue', label: status, icon: Clock }
}

/** A yes / no fact: yes in green text, no in grey. */
export const yesNoStatus = (value: boolean | null | undefined): CellStatus | null =>
  value === null || value === undefined ? null : value ? { tone: 'ok', label: t('common.yes') } : { tone: 'gray', label: t('common.no'), icon: null }

/** A lead stage, a hue per step of the pipeline as on the Kanban; issued and lost are final. */
const STAGE_CELLS: Record<LeadStage, CellTone> = {
  NEW: 'gray',
  CONTACTED: 'blue',
  APPOINTMENT: 'violet',
  MET: 'teal',
  PROPOSAL: 'amber',
  SUBMITTED: 'orange',
  ISSUED: 'green',
  LOST: 'red',
}
export const stageStatus = (stage: LeadStage): CellStatus => ({
  tone: STAGE_CELLS[stage] ?? 'gray',
  label: tDynamic(`stage.${stage}`, stage),
  icon: null,
  strong: stage === 'ISSUED' || stage === 'LOST',
})

/**
 * A count or an amount that needs someone when it is above zero (late leads, lapsed policies, unpaid
 * premium): filled in its tone then, plain otherwise.
 */
export function figureCell<T>(
  of: (row: T) => number | null | undefined,
  tone: CellTone,
  options: { money?: boolean; cell?: (row: T) => TdHTMLAttributes<HTMLTableCellElement> } = {},
) {
  const show = (value: number) => (options.money ? formatVnd(value) : value)
  return statusCell<T>(
    (row) => {
      const value = of(row)
      return value && value > 0 ? { tone, label: show(value), icon: null, strong: true, end: true } : null
    },
    (row) => {
      const value = of(row)
      return value === null || value === undefined ? <NotSet /> : <span className="block text-right tabular-nums">{show(value)}</span>
    },
    options.cell,
  )
}
