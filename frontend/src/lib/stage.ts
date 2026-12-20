import type { CSSProperties } from 'react'
import { tDynamic } from '../i18n'
import type { LeadStage } from './types'

/**
 * Decided 20/12/2026 (owner): one place for a stage's colour and name. Every screen that shows a stage
 * (the steps on the lead page, the Kanban, `StageBadge`) takes its hue from here, so a stage looks the
 * same everywhere and a new colour is changed in `index.css` (`--color-stage-*`) only.
 */
export const stageHue = (stage: LeadStage): CSSProperties => ({ '--stage': `var(--color-stage-${stage.toLowerCase()})` }) as CSSProperties

export const stageLabel = (stage: LeadStage): string => tDynamic(`stage.${stage}`, stage)
