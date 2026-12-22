import { useQuery, useQueryClient } from '@tanstack/react-query'
import { StageBadge } from './StageBadge'
import { ArrowRight, ChevronLeft, ChevronRight, HeartHandshake } from 'lucide-react'
import { useRef, useState, type ReactNode } from 'react'
import { useLocation } from 'react-router-dom'
import { formatDateTime, t } from '../i18n'
import { errorMessage } from '../lib/api'
import { careKindLabel, careResultStatus, isCareResult } from '../lib/care'
import { careTone, interestTone, showDate } from '../lib/leadLabels'
import { useLeadOptions } from '../lib/leadOptions'
import { fromList } from '../lib/leadHome'
import { neighbours } from '../lib/neighbours'
import { keys, queries } from '../lib/queries'
import type { LeadDetail } from '../lib/types'
import { CommentBox, CommentFeed } from './CommentThread'
import { SidePanel } from './SidePanel'
import { StatusText } from './StatusCell'
import { Alert, Badge, Button, IconButton, Spinner, LinkButton } from './ui'
import { OptionLabel } from './OptionIcon'
import { cn } from '@/lib/utils'

/** How many recent notes and contacts the panel shows; the full page has them all. */
const RECENT = 3

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex justify-between gap-4 py-2.5">
      <dt className="flex-none text-ink-meta">{label}</dt>
      <dd className="min-w-0 text-right break-words text-ink-body">{children ?? '-'}</dd>
    </div>
  )
}

/** What was done for the lead, newest first: the last few, and the rest on demand. */
function CareLog({ interactions }: { interactions: LeadDetail['interactions'] }) {
  const items = [...interactions].reverse()
  const [all, setAll] = useState(false)
  if (items.length === 0) return <p className="mt-2 text-caption text-ink-meta">{t('leadCare.empty')}</p>
  return (
    <>
      <ol className="mt-2 space-y-3">
        {(all ? items : items.slice(0, RECENT)).map((item) => (
          <li key={item.id} className="text-caption">
            <p className="flex flex-wrap items-center gap-2 text-ink-meta">
              {item.type !== 'NOTE' && <Badge tone="info">{careKindLabel(item.type)}</Badge>}
              {formatDateTime(item.occurredAt)}
            </p>
            {isCareResult(item.result) && (
              <p className="mt-1 font-medium">
                <StatusText status={careResultStatus(item.result)} />
              </p>
            )}
            {item.note && <p className={cn('mt-1 break-words whitespace-pre-line text-ink-body', !all && 'line-clamp-3')}>{item.note}</p>}
          </li>
        ))}
      </ol>
      {!all && items.length > RECENT && (
        <Button variant="ghost" className="mt-2 -ml-3" onClick={() => setAll(true)}>
          {t('leads.peekAllCare', { count: items.length })}
        </Button>
      )}
    </>
  )
}

/**
 * LEAD-19: a lead at a glance beside the list, opened by clicking its card on the Kanban or from a
 * row. Decided 22/12/2026 (owner): a manager reads the care, sends a comment (CMT-1) and goes on to
 * the next lead here, without opening the full page and finding the list again. Masking and
 * permissions come from the same API as the detail page.
 *
 * `ids` is the order the screen shows; `onCare` (decided 17/12/2026, owner) records a care without
 * leaving the list; `beside` keeps the page behind in use.
 */
export function LeadPeek({
  id,
  ids,
  onStep,
  onClose,
  onCare,
  beside = false,
}: {
  id: string | null
  ids: string[]
  onStep: (id: string) => void
  onClose: () => void
  onCare?: (id: string) => void
  beside?: boolean
}) {
  const location = useLocation()
  const queryClient = useQueryClient()
  const detail = useQuery({ ...queries.lead(id ?? ''), enabled: !!id })
  const catalogue = useLeadOptions()
  const data = id ? detail.data : undefined
  const lead = data?.lead
  // What is typed for a lead waits for it while others are looked at
  const [drafts] = useState(() => new Map<string, string>())
  const commentsRef = useRef<HTMLElement>(null)
  // Reading a lead may take it out of a filtered list (new leads, new comments): the order it was opened from still leads on
  const [order, setOrder] = useState(ids)
  if (id && ids.includes(id) && ids.join() !== order.join()) setOrder(ids)
  const { previous, next, position } = neighbours(order, id ?? '')

  return (
    <SidePanel
      open={!!id}
      onOpenChange={(open) => {
        if (!open) onClose()
      }}
      title={lead?.fullName ?? t('leads.peekTitle')}
      description={lead?.phone}
      beside={beside}
      action={
        position > 0 &&
        order.length > 1 && (
          <div className="flex flex-none items-center">
            <IconButton label={t('leads.peekPrevious')} disabled={!previous} onClick={() => previous && onStep(previous)}>
              <ChevronLeft aria-hidden size={18} />
            </IconButton>
            <span className="text-caption text-ink-meta tabular-nums">{t('leads.peekPosition', { position, total: order.length })}</span>
            <IconButton label={t('leads.peekNext')} disabled={!next} onClick={() => next && onStep(next)}>
              <ChevronRight aria-hidden size={18} />
            </IconButton>
          </div>
        )
      }
      footer={
        id && (
          <div className="flex flex-col gap-2">
            {!detail.isError && (
              <CommentBox
                key={id}
                compact
                path={`/leads/${id}`}
                sentDetail={t('toast.commentSentDetail')}
                draft={drafts.get(id)}
                onDraft={(body) => drafts.set(id, body)}
                onSaved={async () => {
                  await queryClient.invalidateQueries({ queryKey: keys.leads })
                  commentsRef.current?.scrollIntoView({ block: 'start' })
                }}
              />
            )}
            <div className="flex flex-wrap gap-2">
              <LinkButton to={`/leads/${id}`} state={fromList(location)} variant="secondary" className="flex-1 justify-center">
                {t('leads.openDetail')}
                <ArrowRight aria-hidden size={16} />
              </LinkButton>
              {onCare && data && (data.canNote || data.supporting) && (
                <Button variant="primary" className="flex-1 justify-center" onClick={() => onCare(id)}>
                  <HeartHandshake aria-hidden size={16} />
                  {t('leadCare.add')}
                </Button>
              )}
            </div>
          </div>
        )
      }
    >
      {detail.isPending && !!id && <Spinner />}
      {detail.isError && <Alert className="m-5">{errorMessage(detail.error)}</Alert>}
      {lead && data && (
        <div className="space-y-5 px-5 py-5">
          {/* Where it stands: the stage in its Kanban colour, then status and interest */}
          <div className="flex flex-wrap items-center gap-2">
            <StageBadge stage={lead.stage} />
            {lead.careStatus && <Badge tone={careTone(lead.careStatus)}>{catalogue.label('care_status', lead.careStatus)}</Badge>}
            {lead.interest && <Badge tone={interestTone(lead.interest)}>{catalogue.label('interest', lead.interest)}</Badge>}
            {lead.overdue && <Badge tone="danger">{t('leads.badgeOverdue')}</Badge>}
          </div>

          <dl className="divide-y divide-band rounded-md border border-band px-4 text-caption">
            <Fact label={t('leads.assignee')}>{data.assignee ? (data.assignee.name ?? data.assignee.agentCode) : t('leads.unassigned')}</Fact>
            <Fact label={t('leads.source')}><OptionLabel label={catalogue.label('source', lead.source)} icon={catalogue.icon('source', lead.source)} /></Fact>
            {data.campaign && <Fact label={t('leads.campaign')}>{data.campaign.name}</Fact>}
            <Fact label={t('leads.leadDate')}>{showDate(lead.leadDate)}</Fact>
            <Fact label={t('leads.nextAction')}>{lead.nextActionAt ? formatDateTime(lead.nextActionAt) : null}</Fact>
            <Fact label={t('leads.firstContact')}>{lead.firstContactAt ? formatDateTime(lead.firstContactAt) : null}</Fact>
            <Fact label={t('leads.lastContact')}>{lead.lastContactAt ? formatDateTime(lead.lastContactAt) : null}</Fact>
            {lead.email && <Fact label={t('leads.email')}>{lead.email}</Fact>}
          </dl>

          {/* Decided 29/11/2026: the notes are for the assignee, the director and Admin */}
          {data.seesNotes && (
            <section>
              <h3 className="text-caption font-medium text-ink">{t('leadCare.logTitle')}</h3>
              <CareLog key={lead.id} interactions={data.interactions} />
            </section>
          )}

          <section ref={commentsRef} className="scroll-mt-4">
            <h3 className="text-caption font-medium text-ink">
              {t('leads.comments')} ({data.comments.length})
            </h3>
            <div className="mt-2 rounded-md border border-band">
              <CommentFeed comments={data.comments} userNames={data.userNames} />
            </div>
          </section>
        </div>
      )}
    </SidePanel>
  )
}
