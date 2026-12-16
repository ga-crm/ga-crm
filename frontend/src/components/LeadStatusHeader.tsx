import { AlarmClock, CalendarClock, Check, PhoneCall, X } from 'lucide-react'
import { useLayoutEffect, useRef, useState } from 'react'
import { cn } from '@/lib/utils'
import { useContactDeadlineHours } from '../auth/useMe'
import { formatDateTime, t, tDynamic } from '../i18n'
import { vietnamDayOf } from '../lib/calendarGrid'
import type { CellStatus, CellTone } from '../lib/cellTones'
import { careStatus, interestStatus } from '../lib/leadLabels'
import { useLeadOptions } from '../lib/leadOptions'
import { stageStatus } from '../lib/statusCell'
import type { LeadDetail, LeadStage } from '../lib/types'
import { DueDate } from './DueDate'
import { StatusTile, StatusTiles, StatusValue } from './StatusTile'
import { Badge } from './ui'

/** The way a lead goes when it works out; "Thất bại" ends it instead. */
const PIPELINE: LeadStage[] = ['NEW', 'CONTACTED', 'APPOINTMENT', 'MET', 'PROPOSAL', 'SUBMITTED', 'ISSUED']

/**
 * Decided 16/12/2026 (owner, lead page layout A): where the lead stands on its way, as on the Kanban:
 * the steps behind it ticked, its own step in the stage's colour, a lost lead ending in red.
 * Decided 17/12/2026 (owner): the steps behind it are filled too, paler, in the colour of the lead's
 * own step, so the way it has come reads as one bar up to where it is.
 */
export function LeadStageSteps({ stage }: { stage: LeadStage }) {
  const lost = stage === 'LOST'
  const at = PIPELINE.indexOf(stage)
  const reached = lost ? null : stageStatus(stage).tone
  // "Mới" has no colour of its own (a lead nobody has touched): its step and those behind it go blue
  const tone = reached === 'gray' ? 'blue' : reached
  // On a phone the steps scroll sideways: bring the lead's own step into view, without moving the page
  const list = useRef<HTMLOListElement>(null)
  useLayoutEffect(() => {
    const steps = list.current
    const current = steps?.querySelector<HTMLElement>('[aria-current="step"]')
    if (steps && current && steps.scrollWidth > steps.clientWidth) steps.scrollLeft += current.getBoundingClientRect().left - steps.getBoundingClientRect().left - 16
  }, [stage])
  return (
    <ol ref={list} aria-label={t('leads.stage')} className="flex min-w-0 gap-0.5 overflow-x-auto">
      {PIPELINE.map((step, index) => {
        const current = index === at
        const done = !lost && index < at
        return (
          <li key={step} title={tDynamic(`stage.${step}`, step)} aria-current={current ? 'step' : undefined} className={cn('stage-step', (current || done) && `cell-tone-${tone}`, current && 'is-current', done && 'is-done')}>
            {done && <Check aria-hidden className="size-3.5 flex-none" />}
            <span className="truncate">{tDynamic(`stage.${step}`, step)}</span>
          </li>
        )
      })}
      {lost && (
        <li aria-current="step" className="stage-step is-current cell-tone-red">
          <X aria-hidden className="size-3.5 flex-none" />
          <span className="truncate">{tDynamic('stage.LOST', 'LOST')}</span>
        </li>
      )}
    </ol>
  )
}

/**
 * Decided 16/12/2026 (owner, lead page layout A): how long a lead has waited past the contact deadline
 * (LEAD-29: assigned, and nobody has reached the customer within the GA's hours).
 */
export function OverdueBadge({ assignedAt }: { assignedAt: string | null }) {
  const hours = useContactDeadlineHours()
  const [now] = useState(() => Date.now())
  if (!assignedAt) return <Badge tone="danger" icon={AlarmClock}>{t('leads.badgeOverdue')}</Badge>
  const due = new Date(assignedAt).getTime() + hours * 3_600_000
  const late = Math.max(0, now - due)
  const days = Math.floor(late / 86_400_000)
  return (
    <Badge tone="danger" icon={AlarmClock} title={t('leads.overdueSince', { at: formatDateTime(new Date(due).toISOString()), hours })}>
      {days >= 1 ? t('leads.overdueDays', { n: days }) : t('leads.overdueHours', { n: Math.max(1, Math.floor(late / 3_600_000)) })}
    </Badge>
  )
}

/**
 * Decided 16/12/2026 (owner, lead page layout A): the lead's state at a glance, coloured as in the
 * lead list: what the customer wants, how far the care has gone, when the next contact is due (red
 * when past, blue today) and the last contact. Who works the lead opens the status box from the first
 * three.
 */
export function LeadStatusTiles({ detail, onEdit }: { detail: LeadDetail; onEdit?: () => void }) {
  const catalogue = useLeadOptions()
  const [today] = useState(() => vietnamDayOf(new Date()))
  const [now] = useState(() => Date.now())
  const { lead } = detail
  const unset: CellStatus = { tone: 'gray', label: t('common.notSet') }
  const interest = lead.interest ? interestStatus(lead.interest, catalogue.label('interest', lead.interest)) : unset
  const care = lead.careStatus ? careStatus(lead.careStatus, catalogue.label('care_status', lead.careStatus)) : unset
  const next = lead.nextActionAt
  const nextTone: CellTone = !next ? 'gray' : new Date(next).getTime() < now ? 'red' : vietnamDayOf(next) === today ? 'blue' : 'gray'
  return (
    <StatusTiles>
      <StatusTile label={t('leads.interest')} tone={interest.tone} onClick={onEdit} action={t('leads.tileEdit')}>
        <StatusValue status={interest} />
      </StatusTile>
      <StatusTile label={t('leads.care')} tone={care.tone} onClick={onEdit} action={t('leads.tileEdit')}>
        <StatusValue status={care} />
      </StatusTile>
      <StatusTile label={t('leads.nextAction')} tone={nextTone} onClick={onEdit} action={t('leads.tileEdit')}>
        {next ? <DueDate at={next} /> : <StatusValue status={{ tone: 'gray', label: t('leads.nextActionNone'), icon: CalendarClock }} />}
      </StatusTile>
      <StatusTile label={t('leads.lastContact')} tone="gray">
        {lead.lastContactAt ? (
          <StatusValue status={{ tone: 'gray', label: formatDateTime(lead.lastContactAt), icon: PhoneCall }} />
        ) : (
          <StatusValue status={{ tone: 'gray', label: t('leads.lastContactNone'), icon: PhoneCall }} />
        )}
      </StatusTile>
    </StatusTiles>
  )
}
