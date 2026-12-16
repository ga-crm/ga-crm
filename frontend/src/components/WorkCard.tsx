import { useQuery } from '@tanstack/react-query'
import {
  ArrowRight,
  Bell,
  ChevronRight,
  IdCard,
  LifeBuoy,
  ListTodo,
  MessageCircle,
  UserRound,
  UsersRound,
} from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { useState } from 'react'
import type { ReactElement } from 'react'
import { Link } from 'react-router-dom'
import { HoverCard, HoverCardContent, HoverCardTrigger } from '@/components/shadcn/hover-card'
import { cn } from '@/lib/utils'
import { formatDateTime, t } from '../i18n'
import type { MessageKey } from '../i18n'
import { systemText } from '../lib/chat'
import { notificationAge, notificationDetail, notificationText } from '../lib/notificationLabels'
import { queries } from '../lib/queries'
import type { AssignmentRequest, ChatConversationItem } from '../lib/types'
import type { WorkSignals } from '../lib/workSignals'
import { countOfKind, WORK_KINDS } from '../lib/workKinds'
import type { WorkKind } from '../lib/workKinds'
import { LinkButton, Spinner } from './ui'

/** How many items a card lists before "and N more". */
const PREVIEW = 5


/** The tone of a card: its head, its border (decided 16/12/2026, owner: the head's colour) and the age on the right of each row. */
const CARD_TONES = {
  alert: { head: 'bg-alert-band text-alert', age: 'text-alert', border: 'border-alert/50' },
  warning: { head: 'bg-warning-band text-warning', age: 'text-warning', border: 'border-warning/50' },
  info: { head: 'bg-band-blue text-primary-deep', age: 'text-primary-deep', border: 'border-primary/50' },
}

const HOUR = 3_600_000
/** "3 ngày" or "5 giờ" between two instants, rounded down, at least 1 hour. */
function span(fromMs: number, toMs: number, days: MessageKey, hours: MessageKey) {
  const ms = Math.max(toMs - fromMs, 0)
  return ms >= 24 * HOUR ? t(days, { n: Math.floor(ms / (24 * HOUR)) }) : t(hours, { n: Math.max(1, Math.floor(ms / HOUR)) })
}
/** HH:mm in Vietnam time. */
const timeOf = (iso: string) => formatDateTime(iso).slice(-5)
/** dd/mm HH:mm in Vietnam time: the year goes without saying in a card about now. */
const shortDateTime = (iso: string) => {
  const full = formatDateTime(iso)
  return `${full.slice(0, 5)} ${full.slice(-5)}`
}

interface PreviewRow {
  id: string
  to: string
  icon: LucideIcon
  title: string
  meta: string
  /** On the right, in the card's tone: how late, how long waiting, the hour or how many new. */
  age: string
}

/**
 * Decided 16/12/2026 (owner): hovering (or focusing) a work count opens a card: what it counts and the worst
 * case in its head, the first items as rows that open their page, and a button to the list. The header's
 * tiles open it below them; the counts of the sidebar folded to icons open it beside them.
 * `trigger` gets `show` so a focusable trigger can open the card from the keyboard too.
 */
export function WorkHoverCard({
  kind,
  signals,
  side = 'bottom',
  align = 'center',
  sideOffset = 8,
  trigger,
}: {
  kind: WorkKind
  signals: WorkSignals
  side?: 'bottom' | 'right'
  align?: 'center' | 'start' | 'end'
  /** How far below or beside the trigger the card opens. */
  sideOffset?: number
  trigger: (show: (open: boolean) => void) => ReactElement
}) {
  const [open, setOpen] = useState(false)
  return (
    <HoverCard open={open} onOpenChange={setOpen} openDelay={150} closeDelay={120}>
      <HoverCardTrigger asChild>{trigger(setOpen)}</HoverCardTrigger>
      <HoverCardContent
        side={side}
        align={align}
        sideOffset={sideOffset}
        collisionPadding={12}
        className={cn(
          'w-96 max-w-[calc(100vw-1.5rem)] overflow-hidden bg-canvas p-0 text-ink-body',
          // With nothing waiting the head is grey, and so is the border
          countOfKind(kind, signals) > 0 ? CARD_TONES[WORK_KINDS[kind].tone].border : 'border-hairline',
        )}
      >
        {/* A row or the button opens a page behind the card, so the card gets out of the way */}
        <div onClickCapture={() => setOpen(false)}>{open && <WorkCard kind={kind} signals={signals} />}</div>
      </HoverCardContent>
    </HoverCard>
  )
}

function WorkCard({ kind, signals }: { kind: WorkKind; signals: WorkSignals }) {
  // The card mounts when it opens, so ages ("Trễ 3 ngày") are counted from that moment
  const [now] = useState(() => Date.now())
  if (kind === 'leads') return <LeadCard n={signals.overdueLeads} now={now} />
  if (kind === 'requests') return <RequestCard items={signals.pendingRequestItems} now={now} />
  if (kind === 'chat') return <ChatCard n={signals.chatUnread} />
  if (kind === 'notifications') return <NotificationCard n={signals.notificationsUnread} now={now} />
  return <TaskCard kind={kind} signals={signals} now={now} />
}

/** Tasks come with the "Hôm nay" board the header already holds. */
function TaskCard({ kind, signals, now }: { kind: 'tasks' | 'today'; signals: WorkSignals; now: number }) {
  const late = kind === 'tasks'
  const tasks = late ? signals.overdueTaskItems : signals.todayTaskItems
  const rows: PreviewRow[] = tasks.slice(0, PREVIEW).map((task) => ({
    id: task.id,
    // Decided 16/12/2026 (owner): a row opens the lead or client the task is for; a personal task, its list
    to: task.lead ? `/leads/${task.lead.id}` : task.client ? `/clients/${task.client.id}` : WORK_KINDS[kind].to,
    icon: task.lead ? UserRound : task.client ? IdCard : ListTodo,
    title: task.title,
    meta: [task.lead?.fullName ?? task.client?.name ?? t('tasks.personal'), late && t('header.dueOn', { at: shortDateTime(task.dueAt) })].filter(Boolean).join(' · '),
    age: late ? span(Date.parse(task.dueAt), now, 'header.lateDays', 'header.lateHours') : timeOf(task.dueAt),
  }))
  // The head says the worst case: the oldest one late, or the first one due today
  const first = tasks[0]
  const summary = !first ? null : late ? t('header.oldestLate', { age: span(Date.parse(first.dueAt), now, 'header.days', 'header.hours') }) : t('header.firstAt', { time: timeOf(first.dueAt) })
  return <CardBody kind={kind} total={tasks.length} summary={summary} rows={rows} more={tasks.length - rows.length} empty={t(late ? 'header.noOverdueTasks' : 'header.noTodayTasks')} />
}

/** Leads are asked for when the card opens. */
function LeadCard({ n, now }: { n: number; now: number }) {
  // The list has no "longest waiting first" order, so the card takes a page of them and sorts it itself
  const leads = useQuery({ ...queries.leads({ page: 1, pageSize: 50, overdue: '1' }), enabled: n > 0 })
  const waiting = [...(leads.data?.items ?? [])].sort((a, b) => (a.assignedAt ?? '9').localeCompare(b.assignedAt ?? '9'))
  const items = waiting.slice(0, PREVIEW)
  const rows: PreviewRow[] = items.map((lead) => ({
    id: lead.id,
    to: `/leads/${lead.id}`,
    icon: UserRound,
    title: lead.fullName,
    meta: [lead.agentName ?? t('leads.unassigned'), lead.assignedAt && t('header.assignedAt', { at: shortDateTime(lead.assignedAt) })].filter(Boolean).join(' · '),
    age: lead.assignedAt ? span(Date.parse(lead.assignedAt), now, 'header.waitDays', 'header.waitHours') : '',
  }))
  const oldest = items[0]?.assignedAt ?? null
  const summary = oldest ? t('header.oldestWait', { age: span(Date.parse(oldest), now, 'header.days', 'header.hours') }) : null
  const total = leads.data?.total ?? n
  return <CardBody kind="leads" total={total} summary={summary} rows={rows} more={total - rows.length} empty={t('header.noOverdueLeads')} loading={n > 0 && leads.isPending} />
}

/** The requests waiting for this person, oldest first; a row opens the lead or client it is about. */
function RequestCard({ items, now }: { items: AssignmentRequest[]; now: number }) {
  const waiting = [...items].sort((a, b) => a.createdAt.localeCompare(b.createdAt))
  const rows: PreviewRow[] = waiting.slice(0, PREVIEW).map((request) => {
    const [record] = request.records
    const others = request.records.length - 1
    const kindLabel = t(
      request.kind === 'SUPPORT' ? 'assignments.kindSupport' : request.kind === 'LEAVE_SUPPORT' ? 'assignments.kindLeave' : request.kind === 'LEAD' ? 'assignments.kindLead' : 'assignments.kindClient',
      { count: request.records.length },
    )
    return {
      id: request.id,
      // As on the "Duyệt yêu cầu" page: a client, a lead, or the lead's support tab
      to: !record || record.deleted ? WORK_KINDS.requests.to : request.kind === 'CLIENT' ? `/clients/${record.id}` : request.kind === 'LEAD' ? `/leads/${record.id}` : `/leads/${record.id}?tab=support`,
      icon: request.kind === 'CLIENT' ? IdCard : request.kind === 'SUPPORT' || request.kind === 'LEAVE_SUPPORT' ? LifeBuoy : UserRound,
      title: `${record?.name ?? '-'}${others > 0 ? ` ${t('header.andOthers', { n: others })}` : ''}`,
      meta: [kindLabel, request.requestedBy].filter(Boolean).join(' · '),
      age: span(Date.parse(request.createdAt), now, 'header.waitDays', 'header.waitHours'),
    }
  })
  const oldest = waiting[0]?.createdAt
  const summary = oldest ? t('header.oldestWait', { age: span(Date.parse(oldest), now, 'header.days', 'header.hours') }) : null
  return <CardBody kind="requests" total={items.length} summary={summary} rows={rows} more={items.length - rows.length} empty={t('header.noPendingRequests')} />
}

/** What was said last in a conversation, as the chat list shows it. */
function lastLine(item: ChatConversationItem) {
  const last = item.lastMessage
  if (!last) return ''
  if (last.kind === 'SYSTEM') return systemText({ data: last.data ?? {} })
  const text = last.deleted ? t('chat.recalled') : (last.body ?? '')
  return item.kind === 'GROUP' && last.senderName ? `${last.senderName}: ${text}` : text
}

/** The conversations with unread messages, newest first; a row opens the conversation. */
function ChatCard({ n }: { n: number }) {
  const list = useQuery({ ...queries.chatConversations(), enabled: n > 0 })
  const unread = (list.data?.items ?? [])
    .filter((item) => item.unread > 0 && !item.muted)
    .sort((a, b) => (b.lastMessage?.createdAt ?? b.updatedAt).localeCompare(a.lastMessage?.createdAt ?? a.updatedAt))
  const rows: PreviewRow[] = unread.slice(0, PREVIEW).map((item) => ({
    id: item.id,
    to: `/chat?c=${item.id}`,
    icon: item.kind === 'GROUP' ? UsersRound : MessageCircle,
    title: item.title ?? item.other?.name ?? '-',
    meta: lastLine(item),
    age: t('header.newMessages', { n: item.unread }),
  }))
  const summary = unread.length > 0 ? t('header.inChats', { n: unread.length }) : null
  return <CardBody kind="chat" total={n} summary={summary} rows={rows} more={unread.length - rows.length} empty={t('header.noUnreadChat')} loading={n > 0 && list.isPending} />
}

/** The newest unread notifications; a row opens what it is about. */
function NotificationCard({ n, now }: { n: number; now: number }) {
  const list = useQuery({ ...queries.notifications({ pageSize: PREVIEW, unreadOnly: 'true' }), enabled: n > 0 })
  const items = list.data?.items ?? []
  const rows: PreviewRow[] = items.map((item) => ({
    id: item.id,
    to: item.link,
    icon: Bell,
    title: notificationText(item),
    // Decided 16/12/2026 (owner): who a team notice is about, before its age
    meta: [notificationDetail(item), notificationAge(item.createdAt, now)].filter(Boolean).join(' · '),
    age: '',
  }))
  return <CardBody kind="notifications" total={n} summary={null} rows={rows} more={n - rows.length} empty={t('header.noNotifications')} loading={n > 0 && list.isPending} />
}

function CardBody({
  kind,
  total,
  summary,
  rows,
  more,
  empty,
  loading = false,
}: {
  kind: WorkKind
  total: number
  summary: string | null
  rows: PreviewRow[]
  more: number
  empty: string
  loading?: boolean
}) {
  const { icon: Icon, title, tone, to } = WORK_KINDS[kind]
  const look = CARD_TONES[tone]
  return (
    <>
      <div className={cn('flex items-center gap-3 px-4 py-3', total > 0 ? look.head : 'bg-chrome text-ink-meta')}>
        <span className="flex size-9 flex-none items-center justify-center rounded-md bg-canvas/70">
          <Icon aria-hidden size={18} />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-link font-medium">{t(title)}</p>
          {summary && <p className="text-[12px] leading-5 opacity-90">{summary}</p>}
        </div>
        <span className="text-section-title leading-none font-semibold tabular-nums">{total}</span>
      </div>
      {loading ? (
        <Spinner />
      ) : rows.length === 0 ? (
        <p className="px-4 py-5 text-center text-caption text-ink-meta">{empty}</p>
      ) : (
        <ul className="py-1">
          {rows.map((row) => {
            const RowIcon = row.icon
            return (
              <li key={row.id}>
                <Link to={row.to} className="group flex min-h-12 items-center gap-3 px-4 py-2 hover:bg-chrome focus-visible:bg-chrome">
                  <span className="flex size-8 flex-none items-center justify-center rounded-md bg-band text-ink-meta">
                    <RowIcon aria-hidden size={16} />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="line-clamp-2 text-caption font-medium text-ink group-hover:text-primary" title={row.title}>
                      {row.title}
                    </span>
                    {row.meta && (
                      <span className="block truncate text-[12px] leading-5 text-ink-meta tabular-nums" title={row.meta}>
                        {row.meta}
                      </span>
                    )}
                  </span>
                  {row.age && <span className={cn('flex-none text-caption font-medium whitespace-nowrap tabular-nums', look.age)}>{row.age}</span>}
                  <ChevronRight aria-hidden size={16} className="flex-none text-ink-meta opacity-0 transition-opacity group-hover:opacity-100 motion-reduce:transition-none" />
                </Link>
              </li>
            )
          })}
        </ul>
      )}
      <div className="flex items-center justify-between gap-3 border-t border-band px-4 py-2.5">
        <span className="text-[12px] leading-5 text-ink-meta">{more > 0 ? t('header.andMore', { n: more }) : ''}</span>
        <LinkButton to={to} variant="secondary">
          {t('header.seeAll', { n: total })}
          <ArrowRight aria-hidden size={16} />
        </LinkButton>
      </div>
    </>
  )
}
