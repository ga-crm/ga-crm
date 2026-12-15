import { CELL_ICONS } from '../lib/cellTones'
import type { CellStatus } from '../lib/cellTones'

/** The icon and label inside a filled status cell (`statusCell`); the cell gives the colour. */
export function StatusText({ status }: { status: CellStatus }) {
  const Icon = status.icon === null ? null : (status.icon ?? CELL_ICONS[status.tone])
  return (
    <span className={`flex min-w-0 items-center gap-1.5 ${status.end ? 'justify-end tabular-nums' : ''}`} title={status.title ?? (typeof status.label === 'string' ? status.label : undefined)}>
      {Icon && <Icon aria-hidden size={14} className="flex-none" />}
      <span className="truncate">{status.label}</span>
    </span>
  )
}
