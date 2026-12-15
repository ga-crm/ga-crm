import type { ReactNode } from 'react'
import { cn } from '@/lib/utils'
import { CELL_ICONS } from '../lib/cellTones'
import type { CellStatus, CellTone } from '../lib/cellTones'

/**
 * Decided 16/12/2026 (owner, record page layout A): one fact of a record's state at the top of its
 * page, in the tone the same value has in the tables. A tile that opens something is a button, named
 * by what it shows, with what pressing it does for screen readers.
 */
export function StatusTile({ label, tone, onClick, action, title, children }: { label: string; tone: CellTone; onClick?: () => void; /** What pressing it does, read after the tile. */ action?: string; title?: string; children: ReactNode }) {
  const body = (
    <>
      <span className="block text-caption text-ink-body">{label}</span>
      <span className="status-tile-value">{children}</span>
    </>
  )
  // `ok` has no band in a table; a tile with a value always has one, so it fills green (owner, 16/12/2026)
  const className = cn('status-tile', `cell-tone-${tone === 'ok' ? 'green' : tone}`)
  return onClick ? (
    <button type="button" className={className} title={title} onClick={onClick}>
      {body}
      {action && <span className="sr-only">{action}</span>}
    </button>
  ) : (
    <div className={className} title={title}>
      {body}
    </div>
  )
}

/** A tile's value: the status's icon, then its label, which wraps on a phone and is cut from 768 px. */
export function StatusValue({ status }: { status: CellStatus }) {
  const Icon = status.icon === null ? null : (status.icon ?? CELL_ICONS[status.tone])
  return (
    <>
      {Icon && <Icon aria-hidden className="size-4 flex-none" />}
      <span className="min-w-0 md:truncate">{status.label}</span>
    </>
  )
}

/** The row of tiles: two to a row on a phone, four from 768 px. */
export function StatusTiles({ children }: { children: ReactNode }) {
  return <div className="grid grid-cols-2 gap-2 md:grid-cols-4">{children}</div>
}
