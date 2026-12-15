import { Award, Crown, Gem, Heart, Medal } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import type { CellStatus, CellTone } from './cellTones'

/**
 * CUS-2, decided 26/11/2026: each client tier has its own icon and colour, so tiers are told apart
 * at a glance: a heart for "Thân thiết", a medal for "Bạc", a crown for "Vàng", a gem for
 * "Kim Cương". The colours are theme tokens (`tier-*`), text on its own band.
 */
export const TIERS: Record<string, { icon: LucideIcon; tone: string; cell: CellTone }> = {
  'Thân thiết': { icon: Heart, tone: 'bg-tier-member-band text-tier-member', cell: 'tier-member' },
  Bạc: { icon: Medal, tone: 'bg-tier-silver-band text-tier-silver', cell: 'tier-silver' },
  Vàng: { icon: Crown, tone: 'bg-tier-gold-band text-tier-gold', cell: 'tier-gold' },
  'Kim Cương': { icon: Gem, tone: 'bg-tier-diamond-band text-tier-diamond', cell: 'tier-diamond' },
}

/** A tier written another way (an older file) keeps a neutral badge rather than a wrong colour. */
export const OTHER_TIER = { icon: Award, tone: 'bg-band text-ink-meta', cell: 'gray' as CellTone }

/** Decided 16/12/2026 (owner, table layout B): a tier filling its table cell in its own colours. */
export const tierStatus = (tier: string): CellStatus => {
  const { icon, cell } = TIERS[tier] ?? OTHER_TIER
  return { tone: cell, label: tier, icon, strong: true }
}
