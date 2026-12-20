import type { CSSProperties, ReactNode } from 'react'
import type { LucideIcon } from 'lucide-react'
import { cn } from '@/lib/utils'
import { CELL_ICONS } from '../lib/cellTones'
import type { CellStatus, CellTone } from '../lib/cellTones'

/** The plain tones a tile can take as its own hue. */
export type TileHue = Exclude<CellTone, 'ok' | `tier-${string}`>

/**
 * Decided 16/12/2026 (owner, record page layout A): one fact of a record's state at the top of its
 * page, in the tone the same value has in the tables. A tile that opens something is a button, named
 * by what it shows, with what pressing it does for screen readers.
 */
export function StatusTile({ label, tone, hue, icon: Icon, onClick, action, title, children }: { label: string; tone: CellTone; /** Decided 18/12/2026 (owner): the tile's own colour, so tiles side by side tell apart even when empty; a `--color-cell-*` name. */ hue?: TileHue; /** Shown on a tile of the hue before the label. */ icon?: LucideIcon; onClick?: () => void; /** What pressing it does, read after the tile. */ action?: string; title?: string; children: ReactNode }) {
  const body = (
    <>
      {hue ? (
        <span className="status-tile-label">
          {Icon && (
            <span aria-hidden className="status-tile-icon">
              <Icon size={13} />
            </span>
          )}
          {label}
        </span>
      ) : (
        <span className="block text-caption text-ink-body">{label}</span>
      )}
      <span className="status-tile-value">{children}</span>
    </>
  )
  // `ok` has no band in a table; a tile with a value always has one, so it fills green (owner, 16/12/2026)
  const className = cn('status-tile', `cell-tone-${tone === 'ok' ? 'green' : tone}`, hue && 'has-hue')
  // Decided 20/12/2026 (owner): a tile filled red (what needs someone now) takes red for its label, icon
  // and hover edge too, so nothing of its own hue clashes with the fill
  const own = hue && tone === 'red' ? 'red' : hue
  const style = own ? ({ '--hue': own === 'gray' ? 'var(--color-ink-meta)' : `var(--color-cell-${own})` } as CSSProperties) : undefined
  return onClick ? (
    <button type="button" className={className} style={style} title={title} onClick={onClick}>
      {body}
      {action && <span className="sr-only">{action}</span>}
    </button>
  ) : (
    <div className={className} style={style} title={title}>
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
      {/* Decided 20/12/2026 (owner): a long value (a GA's own care label) folds onto a second line rather than losing its end */}
      <span className="min-w-0 md:line-clamp-2" title={typeof status.label === 'string' ? status.label : undefined}>
        {status.label}
      </span>
    </>
  )
}

/**
 * The row of tiles: two to a row on a phone, four from 768 px. Decided 20/12/2026 (owner): with `fit`
 * (one row of four), each tile is as wide as its value needs and the rest of the row is shared out, so
 * a long value (a GA's own care label) stays on one line and the row keeps one height.
 */
export function StatusTiles({ fit = false, children }: { fit?: boolean; children: ReactNode }) {
  return <div className={cn('grid grid-cols-2 gap-2', fit ? 'md:grid-cols-[repeat(4,auto)]' : 'md:grid-cols-4')}>{children}</div>
}
