import { Bug, CircleHelp, Lightbulb, MessageSquare } from 'lucide-react'
import { t } from '../i18n'
import type { CellStatus } from './cellTones'
import type { FeedbackKind } from './types'

/** Decided 17/12/2026 (owner): feedback on the platform; the API checks the same limits. */
export const FEEDBACK = { images: 3, bodyMax: 2000 } as const
export const FEEDBACK_KINDS: readonly FeedbackKind[] = ['BUG', 'IDEA', 'HARD_TO_USE', 'OTHER']

const LOOK: Record<FeedbackKind, Omit<CellStatus, 'label'> & { label: () => string }> = {
  BUG: { tone: 'red', icon: Bug, label: () => t('feedback.kind.BUG') },
  IDEA: { tone: 'blue', icon: Lightbulb, label: () => t('feedback.kind.IDEA') },
  HARD_TO_USE: { tone: 'amber', icon: CircleHelp, label: () => t('feedback.kind.HARD_TO_USE') },
  OTHER: { tone: 'gray', icon: MessageSquare, label: () => t('feedback.kind.OTHER') },
}

/** A kind as a chip in the form and a cell in the list, in the same colour. */
export const feedbackKindStatus = (kind: FeedbackKind): CellStatus => ({ ...LOOK[kind], label: LOOK[kind].label() })

/** Where the API streams a screenshot; the session cookie goes with it, so <img> works directly. */
export const feedbackImageUrl = (feedbackId: string, imageId: string, small = false) =>
  `/api/v1/feedback/${feedbackId}/images/${imageId}${small ? '?size=small' : ''}`
