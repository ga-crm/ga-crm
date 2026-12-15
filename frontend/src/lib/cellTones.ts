import { CircleAlert, CircleCheck, CircleMinus, CircleX, Info, Star } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import type { ReactNode } from 'react'

/**
 * Decided 16/12/2026 (owner, table layout B): a status in a table fills its whole cell, as in the GA's
 * spreadsheet, and keeps its icon and label so colour is never the only sign. `gray` leaves the cell
 * white (a value that says nothing is happening yet); `ok` leaves it white with green text, for the usual
 * good state (an active policy, an active account). Tones are `--color-cell-*` tokens; tiers keep their
 * own `--color-tier-*` colours.
 */
export type CellTone = 'blue' | 'teal' | 'green' | 'orange' | 'red' | 'amber' | 'violet' | 'gray' | 'ok' | 'tier-member' | 'tier-silver' | 'tier-gold' | 'tier-diamond'

export interface CellStatus {
  tone: CellTone
  label: ReactNode
  /** The icon before the label; the tone's own when omitted, none with null. */
  icon?: LucideIcon | null
  /** A final outcome (won, dropped) reads in a heavier weight. */
  strong?: boolean
  /** A number or an amount: icon and figure sit at the right edge. */
  end?: boolean
  title?: string
}

/** The icon a tone shows when its status names none: the same as the kit's badges. */
export const CELL_ICONS: Partial<Record<CellTone, LucideIcon>> = {
  blue: Info,
  teal: Info,
  gray: CircleMinus,
  ok: CircleCheck,
  green: CircleCheck,
  amber: CircleAlert,
  orange: CircleAlert,
  red: CircleX,
  violet: Star,
}
