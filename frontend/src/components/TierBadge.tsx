import { cn } from '@/lib/utils'
import { OTHER_TIER, TIERS } from '../lib/tiers'

export function TierBadge({ tier, className }: { tier: string; className?: string }) {
  const { icon: Icon, tone } = TIERS[tier] ?? OTHER_TIER
  return (
    // Sample B (29/11/2026): a border of its own colour, like every other tag
    <span className={cn('inline-flex items-center gap-1 rounded-sm border border-current/30 px-1.5 py-px text-caption font-medium whitespace-nowrap', tone, className)}>
      <Icon aria-hidden size={13} className="flex-none" />
      {tier}
    </span>
  )
}

/**
 * Decided 16/12/2026 (owner, client list layout A): the tier is who the client is, not a state to act
 * on, so its colour stays on the icon and the cell stays white.
 */
export function TierText({ tier }: { tier: string }) {
  const { icon: Icon, cell } = TIERS[tier] ?? OTHER_TIER
  return (
    <span className={cn('inline-flex items-center gap-1.5 whitespace-nowrap text-ink-body', `cell-tone-${cell}`)}>
      <Icon aria-hidden className="size-4 flex-none" style={{ color: 'var(--tone-ink)' }} />
      {tier}
    </span>
  )
}
