import { Check, X } from 'lucide-react'
import { cn } from '@/lib/utils'
import { stageHue, stageLabel } from '../lib/stage'
import type { LeadStage } from '../lib/types'

/**
 * Decided 20/12/2026 (owner): a lead's stage as a tag, in the colour of its step on the lead page
 * (`.stage-badge` in index.css, hue from `stageHue`). Use it wherever a stage shows outside a table
 * cell, so the colours are defined once. A won ("Đã cấp HĐ") or lost lead carries its tick or cross.
 */
export function StageBadge({ stage, className }: { stage: LeadStage; className?: string }) {
  const label = stageLabel(stage)
  const Icon = stage === 'ISSUED' ? Check : stage === 'LOST' ? X : null
  return (
    <span data-slot="stage-badge" title={label} style={stageHue(stage)} className={cn('stage-badge', className)}>
      {Icon ? <Icon aria-hidden className="stage-badge-icon size-3 flex-none" /> : <span aria-hidden className="stage-badge-dot" />}
      <span className="min-w-0 truncate">{label}</span>
    </span>
  )
}
