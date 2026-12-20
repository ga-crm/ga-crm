import { AlarmClock, CalendarClock, Check, HeartHandshake, PhoneCall, Target, X } from 'lucide-react'
import { useLayoutEffect, useRef, useState } from 'react'
import { ToggleGroup, ToggleGroupItem } from '@/components/shadcn/toggle-group'
import { cn } from '@/lib/utils'
import { useContactDeadlineHours } from '../auth/useMe'
import { formatDateTime, t, tDynamic } from '../i18n'
import { vietnamDayOf } from '../lib/calendarGrid'
import type { CellStatus, CellTone } from '../lib/cellTones'
import { careStatus, interestStatus } from '../lib/leadLabels'
import { stageHue } from '../lib/stage'
import { useLeadOptions } from '../lib/leadOptions'
import type { LeadDetail, LeadStage } from '../lib/types'
import { DueDate } from './DueDate'
import { StatusTile, StatusTiles, StatusValue, type TileHue } from './StatusTile'
import { isUnlogged } from '../lib/care'
import { Badge } from './ui'

/** The way a lead goes when it works out; "Thất bại" ends it instead. */
const PIPELINE: LeadStage[] = ['NEW', 'CONTACTED', 'APPOINTMENT', 'MET', 'PROPOSAL', 'SUBMITTED', 'ISSUED']

/**
 * Decided 20/12/2026 (owner): the stage picked in the update form, laid out as the steps on the lead
 * page so a click picks it, with no dropdown. The steps before the picked one are ticked.
 */
export function LeadStagePicker({ id, value, options, locked = [], onChange }: { id?: string; value: LeadStage; options: readonly LeadStage[]; /** Steps shown but not to be picked. */ locked?: readonly LeadStage[]; onChange: (stage: LeadStage) => void }) {
  const at = value === 'LOST' ? -1 : options.indexOf(value)
  const hue = stageHue
  return (
    <ToggleGroup id={id} type="single" spacing={0} value={value} aria-label={t('leads.stage')} onValueChange={(next) => next && onChange(next as LeadStage)} className="stage-picker flex w-full min-w-0 flex-wrap items-center gap-y-2">
      {options.map((step, index) => {
        const current = step === value
        const done = index < at && step !== 'LOST'
        const Icon = step === 'LOST' ? X : done || current ? Check : null
        return (
          // A dash goes with the step after it, so a row never ends on one
          <span key={step} className={cn('flex flex-none items-center', step === 'LOST' && index > 0 && 'ml-4')}>
            {index > 0 && step !== 'LOST' && <span aria-hidden className="stage-sep">-</span>}
            <ToggleGroupItem value={step} disabled={locked.includes(step)} style={hue(step)} className={cn('stage-step', current && 'is-current', done && 'is-done')}>
              {Icon && <Icon aria-hidden className="stage-step-icon size-3.5 flex-none" />}
              <span className="stage-step-label">{tDynamic(`stage.${step}`, step)}</span>
            </ToggleGroupItem>
          </span>
        )
      })}
    </ToggleGroup>
  )
}

/**
 * Decided 16/12/2026 (owner, lead page layout A): where the lead stands on its way, as on the Kanban.
 * Decided 18/12/2026 (owner, replacing the one colour of 17/12/2026): every step keeps the standard
 * colour of its stage (`--color-stage-*`, the Kanban's columns): the steps behind the lead pale and
 * ticked, its own step full, the steps ahead plain. A lost lead shows how far it came (`lostFrom`, the
 * stage it left for "Thất bại") and ends in red.
 */
export function LeadStageSteps({ stage, lostFrom }: { stage: LeadStage; lostFrom?: LeadStage | null }) {
  const lost = stage === 'LOST'
  const at = PIPELINE.indexOf(lost ? (lostFrom ?? 'NEW') : stage)
  // On a phone the steps scroll sideways: bring the lead's own step into view, without moving the page
  const list = useRef<HTMLOListElement>(null)
  useLayoutEffect(() => {
    const steps = list.current
    const current = steps?.querySelector<HTMLElement>('[aria-current="step"]')
    if (steps && current && steps.scrollWidth > steps.clientWidth) steps.scrollLeft += current.getBoundingClientRect().left - steps.getBoundingClientRect().left - 16
  }, [stage])
  const hue = stageHue
  return (
    <ol ref={list} aria-label={t('leads.stage')} className="flex min-w-0 gap-0.5 overflow-x-auto">
      {PIPELINE.map((step, index) => {
        const current = !lost && index === at
        // A lost lead went through the stage it left from, so that step is ticked too
        const done = lost ? index <= at : index < at
        return (
          <li key={step} title={tDynamic(`stage.${step}`, step)} aria-current={current ? 'step' : undefined} style={hue(step)} className={cn('stage-step', current && 'is-current', done && 'is-done')}>
            {done && <Check aria-hidden className="stage-step-icon size-3.5 flex-none" />}
            <span className="truncate">{tDynamic(`stage.${step}`, step)}</span>
          </li>
        )
      })}
      {lost && (
        <li aria-current="step" style={hue('LOST')} className="stage-step is-current">
          <X aria-hidden className="stage-step-icon size-3.5 flex-none" />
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
  // Decided 20/12/2026 (owner): one icon to a tile, its label's; the value shows none of its own
  const interest = { ...(lead.interest ? interestStatus(lead.interest, catalogue.label('interest', lead.interest)) : unset), icon: null }
  // Decided 18/12/2026 (owner): the interest tile takes the colour of the product the customer wants
  // ("Nhân thọ" green, "Thẻ sức khỏe" teal), grey while nobody knows; interests use plain tones only
  // Decided 20/12/2026 (owner, replacing 18/12/2026): the care tile no longer takes the stage's colour,
  // which repeated the bar above; it has its own violet, and the result reads in its table colour
  // ("Tiềm năng thấp" blue, "Tiềm năng cao" violet, "Đã chốt" green...). "Chốt xịt" reads with its reason
  const careLabel = (code: string) => catalogue.label('care_status', code) + (code === 'DROPPED' && lead.lostReason ? ` · ${lead.lostReason}` : '')
  const care = { ...(lead.careStatus ? careStatus(lead.careStatus, careLabel(lead.careStatus)) : unset), icon: null }
  const next = lead.nextActionAt
  const unlogged = isUnlogged(lead)
  const overdue = !!next && new Date(next).getTime() < now
  // Decided 20/12/2026 (owner): a passed or today's appointment fills blue, as "Đã liên hệ" in the bar
  // above, not red; "Đã quá hẹn" stays in its tooltip and for screen readers
  const nextTone: CellTone = next && (overdue || vietnamDayOf(next) === today) ? 'blue' : 'gray'
  return (
    <StatusTiles fit>
      <StatusTile label={t('leads.interest')} hue={interest.tone as TileHue} icon={Target} tone={interest.tone} onClick={onEdit} action={t('leads.tileEdit')}>
        <StatusValue status={interest} />
      </StatusTile>
      <StatusTile label={t('leads.care')} hue="violet" icon={HeartHandshake} tone={care.tone} onClick={onEdit} action={t('leads.tileEdit')}>
        <StatusValue status={care} />
      </StatusTile>
      <StatusTile label={t('leads.nextAction')} hue="blue" icon={CalendarClock} tone={nextTone} onClick={onEdit} action={t('leads.tileEdit')}>
        {overdue ? (
          <span className="font-medium text-cell-blue" title={t('due.overdue')}>
            {formatDateTime(next)}
            <span className="sr-only">{t('due.overdue')}</span>
          </span>
        ) : next ? (
          <DueDate at={next} icon={false} />
        ) : (
          <StatusValue status={{ tone: 'gray', label: t('leads.nextActionNone'), icon: null }} />
        )}
      </StatusTile>
      {/* Decided 20/12/2026 (owner): a lead past "Mới" with no contact logged warns its agent here */}
      <StatusTile label={t('leads.lastContact')} hue="orange" icon={PhoneCall} tone={unlogged ? 'amber' : 'gray'}>
        <StatusValue status={{ tone: unlogged ? 'amber' : 'gray', label: lead.lastContactAt ? formatDateTime(lead.lastContactAt) : t(unlogged ? 'leads.unlogged' : 'leads.lastContactNone'), icon: null }} />
      </StatusTile>
    </StatusTiles>
  )
}
