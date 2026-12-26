import { zodResolver } from '@hookform/resolvers/zod'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { AlarmClock, ArrowLeft, CalendarClock, CircleX, Handshake, History, LayoutGrid, Link2, ListChecks, Pencil, Phone, Plus, UserPlus, UserRound } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useForm } from 'react-hook-form'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { z } from 'zod'
import { CommentThread } from '../components/CommentThread'
import { DataTable } from '../components/DataTable'
import { LeadAssignmentLog } from '../components/LeadAssignmentLog'
import { cn } from '@/lib/utils'
import { LeadAssignDialog } from '../components/LeadAssignDialog'
import { EditLeadForm } from '../components/LeadEditForm'
import { DeleteLeadForm, MergeLeadForm } from '../components/LeadRemoval'
import { LeadLinkTab } from '../components/LeadClientLink'
import { SupportTab } from '../components/LeadSupporters'
import { CareLogDialog } from '../components/CareLogDialog'
import { StatusText } from '../components/StatusCell'
import { CARE_RESULTS, careKindLabel, careResultStatus, dayLabel, isCareResult, writtenLate } from '../lib/care'
import { LeadConvertDialog } from '../components/LeadConvertDialog'
import { LeadStatusDialog } from '../components/LeadStatusDialog'
import { LeadStageSteps, LeadStatusTiles, OverdueBadge } from '../components/LeadStatusHeader'
import { hasPermission, hasRole } from '../auth/access'
import { useMe } from '../auth/useMe'
import { Alert, Badge, Button, ChoiceChips, ConfirmDialog, Container, Dialog, EmptyState, LinkButton, PhoneLine, RowMenu, TruncatedText, Field, Input, Notice, Spinner, TabBar, Textarea, Checkbox, DialogForm } from '../components/ui'
import { formatDate, formatDateTime, t, tDynamic } from '../i18n'
import type { MessageKey } from '../i18n'
import { api, errorMessage } from '../lib/api'
import { useLeadHome } from '../lib/leadHome'
import { fromLocalInput, historyValue, showDate, toLocalInput } from '../lib/leadLabels'
import { keys, queries } from '../lib/queries'
import { toast } from '../lib/toast'
import { useLeadOptions } from '../lib/leadOptions'
import type { LeadDetail, LeadStage, LeadTask } from '../lib/types'
import { NoteImageStrip } from '../components/NoteImageTray'
import { NoteImagePreview } from '../components/NoteImagePreview'
import { useSelectedTabInView } from '../lib/useSelectedTabInView'
import { useUrlState } from '../lib/useUrlState'
import { requiredText } from '../lib/validation'
import { OptionLabel } from '../components/OptionIcon'
import { DetailPanel, Fact, FactGroup, LongFact } from '../components/DetailParts'
import { LeadDescription } from '../components/LeadDescription'

function useRefresh(id: string) {
  const queryClient = useQueryClient()
  return () => queryClient.invalidateQueries({ queryKey: keys.leads }).then(() => queries.lead(id))
}

/**
 * CMT-1, CMT-4, CMT-5. Decided 29/11/2026: the lead belongs to the agent it is given to, so a
 * comment names nobody else (no @); it reaches the people who already see the lead. Decided
 * 09/12/2026 (owner): the comments sit on the overview tab rather than in a tab of their own.
 */
function CommentsPanel({ detail }: { detail: LeadDetail }) {
  const refresh = useRefresh(detail.lead.id)
  return (
    // Room below, so the utility button never covers "Gửi" at the end of the column
    <div id="lead-comments" className="mt-6 scroll-mt-4 pb-6 @3xl:pb-32">
      <DetailPanel title={`${t('leads.comments')} (${detail.comments.length})`}>
        <CommentThread comments={detail.comments} userNames={detail.userNames} path={`/leads/${detail.lead.id}`} sentDetail={t('toast.commentSentDetail')} onSaved={refresh} mentions={false} feed />
      </DetailPanel>
    </div>
  )
}

/** NOTE-8: the author's own entry, within 24 hours; the text before is kept in the history. */
function EditNoteForm({ detail, item, onClose }: { detail: LeadDetail; item: LeadDetail['interactions'][number]; onClose: () => void }) {
  const refresh = useRefresh(detail.lead.id)
  const [body, setBody] = useState(item.note)
  const [outcome, setOutcome] = useState(item.outcome ?? '')
  const [result, setResult] = useState(item.result ?? '')
  // Decided 17/12/2026 (owner, rule 10): a care entry changes its result and note; its note may be blank
  const care = isCareResult(item.result)
  const save = useMutation({
    mutationFn: () =>
      api.patch(`/leads/${detail.lead.id}/notes/${item.id}`, {
        body: body.trim(),
        ...(care ? { result } : item.type !== 'NOTE' && { outcome: outcome.trim() || null }),
      }),
    onSuccess: async () => {
      await refresh()
      toast.success(t('toast.noteEdited'))
      onClose()
    },
  })
  return (
    <DialogForm
      onSubmit={(event) => {
        event.preventDefault()
        if (care || body.trim()) save.mutate()
      }}
      onCancel={onClose}
      submitLabel={t('common.save')}
      pending={save.isPending}
      submitDisabled={!care && !body.trim()}
      error={save.isError ? errorMessage(save.error) : undefined}
    >
      <p className="mb-3 text-caption text-ink-meta">{t('leads.editNoteHelp')}</p>
      {care && (
        <Field label={t('leadCare.stepResult')} htmlFor="edit-result">
          <ChoiceChips id="edit-result" label={t('leadCare.stepResult')} value={result} onChange={(value) => value && setResult(value)} options={CARE_RESULTS.map((value) => ({ value, status: careResultStatus(value) }))} />
        </Field>
      )}
      {!care && item.type !== 'NOTE' && (
        <Field label={t('leads.outcome')} htmlFor="edit-outcome">
          <Input id="edit-outcome" maxLength={200} placeholder={t('placeholder.outcome')} value={outcome} onChange={(event) => setOutcome(event.target.value)} />
        </Field>
      )}
      <Field label={t('leads.noteText')} htmlFor="edit-note" required={!care}>
        <Textarea id="edit-note" rows={4} maxLength={4000} value={body} onChange={(event) => setBody(event.target.value)} />
      </Field>
    </DialogForm>
  )
}

function Timeline({ detail }: { detail: LeadDetail }) {
  const refresh = useRefresh(detail.lead.id)
  const { data: me } = useMe()
  const url = useUrlState()
  const [now] = useState(() => Date.now())
  const [removing, setRemoving] = useState<LeadDetail['interactions'][number] | null>(null)
  const editing = detail.interactions.find((item) => item.id === url.get('note'))
  const mine = (item: LeadDetail['interactions'][number]) => item.createdBy === me?.user.id && item.source === 'APP' && now - new Date(item.createdAt ?? item.occurredAt).getTime() < 24 * 3_600_000
  // Decided 17/12/2026 (owner, rule 10): a plain note goes within 24 hours, a care entry only within 15 minutes
  const removable = (item: LeadDetail['interactions'][number]) => item.type === 'NOTE' || (isCareResult(item.result) && now - new Date(item.createdAt ?? item.occurredAt).getTime() < 15 * 60_000)
  // Decided 17/12/2026 (owner, rule 7): whoever holds the lead and its supporters write the care log
  const canCare = detail.canNote || detail.supporting
  const remove = useMutation({
    mutationFn: (item: LeadDetail['interactions'][number]) => api.delete(`/leads/${detail.lead.id}/notes/${item.id}`),
    onSuccess: async () => {
      await refresh()
      toast.info(t('toast.noteDeleted'))
      setRemoving(null)
    },
  })
  // Decided 17/12/2026 (owner): "Quá trình chăm sóc" replaces the notes, newest first, so the GA director
  // and the line manager read how the agent cares for the customer
  const notes = [...detail.interactions].reverse()
  // Decided 17/12/2026 (owner): every note and contact written before the care log (and the first note
  // of the lead, or one from a file) stays whole, under "Ghi chú trước đó"; seminar check-ins are care
  const isCare = (item: LeadDetail['interactions'][number]) => isCareResult(item.result) || item.type === 'SEMINAR'
  const care = notes.filter(isCare)
  const earlier = notes.filter((item) => !isCare(item))
  const entry = (item: LeadDetail['interactions'][number]) => {
    // Notes are the assignee's: the writer is named only when it is someone else (a form, the first note)
    const author = item.createdBy ? (detail.userNames[item.createdBy] ?? '-') : t('leads.byForm')
    const assignee = detail.assignee?.name
    return (
      <li key={item.id} className="px-4 py-3 sm:px-5">
        <div className="flex items-start gap-2">
          <p className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2 gap-y-1 text-caption text-ink-meta">
            <span className="inline-flex items-center gap-1.5 tabular-nums">
              <CalendarClock aria-hidden size={14} className="flex-none" />
              {formatDateTime(item.occurredAt)}
            </span>
            {item.type !== 'NOTE' && <Badge tone="info">{careKindLabel(item.type)}</Badge>}
            {/* Entries no agent wrote show where they came from, and do not count as care */}
            {item.initial && <Badge tone="muted">{t('leads.initialNote')}</Badge>}
            {item.source === 'IMPORT' && <Badge tone="muted">{t('leadCare.fromFile')}</Badge>}
            {item.type === 'SEMINAR' && !isCareResult(item.result) && <Badge tone="muted">{t('leadCare.seminarCheckIn')}</Badge>}
            {author !== assignee && <span>{t('leads.by', { name: author })}</span>}
            {item.editedAt && <span>· {t('leads.edited')}</span>}
            {/* Rule 9: only a care entry says it was written late; older notes kept the time they were typed for */}
              {isCareResult(item.result) && writtenLate(item.occurredAt, item.createdAt) && <span>· {writtenLate(item.occurredAt, item.createdAt)}</span>}
          </p>
          {mine(item) && (
            <RowMenu
              label={t('common.more')}
              items={[
                { label: t('leads.editNote'), onSelect: () => url.set({ note: item.id }, { push: true }) },
                ...(removable(item) ? [{ label: t('leads.deleteNote'), danger: true, onSelect: () => setRemoving(item) }] : []),
              ]}
            />
          )}
        </div>
        {isCareResult(item.result) && (
          <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-caption">
            <span className="font-medium"><StatusText status={careResultStatus(item.result)} /></span>
            {item.nextOn && <span className="text-ink-meta">{t('leadCare.nextOnShort', { day: dayLabel(item.nextOn) })}</span>}
            {/* Rule 14: kept the promise before it, or how many days late it came */}
            {item.lateDays === 0 && <Badge tone="success">{t('leadCare.onTime')}</Badge>}
            {!!item.lateDays && <Badge tone="danger">{t('leadCare.late', { count: item.lateDays })}</Badge>}
          </div>
        )}
        {item.outcome && <p className="mt-1 text-caption font-medium text-ink">{item.outcome}</p>}
        {item.note && <p className="mt-1 text-caption break-words whitespace-pre-wrap text-ink-body">{item.note}</p>}
        <NoteImageStrip leadId={detail.lead.id} images={item.images} onOpen={(id) => url.set({ image: id }, { push: true })} />
      </li>
    )
  }
  if (!detail.seesNotes) return null
  return (
    <div>
    <DetailPanel
      title={`${t('leadCare.logTitle')} (${care.length})`}
      action={
        canCare ? (
          <Button variant="secondary" onClick={() => url.set({ care: detail.lead.id }, { push: true })}>
            <Plus aria-hidden className="size-4" />
            {t('leadCare.addShort')}
          </Button>
        ) : undefined
      }
    >
      {!canCare && <p className="border-b border-band bg-chrome px-4 py-2.5 text-caption text-ink-meta sm:px-5">{t('leadCare.readOnly')}</p>}
      {care.length === 0 ? (
        <p className="px-4 py-6 text-center text-caption text-ink-meta sm:px-5">{t(canCare ? 'leadCare.emptyMine' : 'leadCare.empty')}</p>
      ) : (
        <ol className="max-h-[32rem] divide-y divide-band overflow-y-auto @3xl:max-h-none @3xl:overflow-visible">{care.map(entry)}</ol>
      )}
      {/* Decided 17/12/2026 (owner): what was written before the care log is kept, apart and read-only in spirit */}
      {earlier.length > 0 && (
        <>
          <h3 className="border-y border-band bg-chrome px-4 py-2 text-caption font-medium text-ink-meta sm:px-5">{t('leadCare.earlier', { count: earlier.length })}</h3>
          <ol className="max-h-[32rem] divide-y divide-band overflow-y-auto @3xl:max-h-none @3xl:overflow-visible">{earlier.map(entry)}</ol>
        </>
      )}
    </DetailPanel>
      {/* Decided 17/12/2026: the image's id stays in the URL like any dialog; stepping replaces it, so Back closes */}
      <NoteImagePreview leadId={detail.lead.id} notes={notes} imageId={url.get('image') || null} onShow={(id) => url.set({ image: id })} onClose={() => url.set({ image: null })} />
      <Dialog title={t('leads.editNoteTitle')} open={!!editing} onClose={() => url.set({ note: null })}>
        {editing && <EditNoteForm key={editing.id} detail={detail} item={editing} onClose={() => url.set({ note: null })} />}
      </Dialog>
      <ConfirmDialog message={removing ? t('leads.deleteNoteConfirm') : null} danger pending={remove.isPending} error={remove.isError ? errorMessage(remove.error) : undefined} onConfirm={() => removing && remove.mutate(removing)} onClose={() => setRemoving(null)} />
    </div>
  )
}

/** A column of the info tab: scrolls on its own once the two sit side by side. */
const COLUMN = '@3xl:min-h-0 @3xl:overflow-y-auto @3xl:pb-2'

function InfoTab({ detail }: { detail: LeadDetail }) {
  const { lead, canWork, campaign } = detail
  const catalogue = useLeadOptions()
  return (
    // Decided 10/12/2026 (owner): from 768 px of content the facts sit in a side column and the work
    // (comments, status, notes) takes the rest, each scrolling on its own under the lead's name and
    // tabs; narrower, one column that scrolls
    <Container className="@container flex flex-col pb-4 md:min-h-0 md:flex-1 md:overflow-y-auto">
      {/* Decided 27/11/2026: a lead back in the pool says when, from whom and why */}
      {lead.releasedAt && !lead.assignedAgentCode && (
        <div className="flex-none pb-3">
          <Notice>
            {t('leads.released', {
              at: formatDateTime(lead.releasedAt),
              agent: lead.releasedFrom ? (detail.agentNames[lead.releasedFrom] ?? lead.releasedFrom) : '-',
              reason: lead.releaseReason ? tDynamic(`leads.releaseReason.${lead.releaseReason}`, lead.releaseReason) : '-',
            })}
          </Notice>
        </div>
      )}
      {/* Decided 17/12/2026 (owner, overview layout A, replacing the equal halves of 16/12/2026): the care
          log is the agent's daily work and what the GA director reads, so it takes the wide column; the
          comments and the lead's facts share the narrow one. Decided 20/12/2026 (owner): the facts on the
          left, wider (60 : 40); the care log and, since 22/12/2026, the comments under it on the right.
          One column on a phone: care, comments, facts */}
      <div className="grid gap-6 @3xl:min-h-0 @3xl:flex-1 @3xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] @3xl:grid-rows-[minmax(0,1fr)] [&>*]:min-w-0">
      <div className={cn(COLUMN, '@3xl:order-last')}>
        {!canWork && (
          <div className="mb-6">
            <Notice>{t(detail.supporting ? 'leads.supportingNotice' : 'leads.viewOnly', { name: detail.assignee?.name ?? '-' })}</Notice>
          </div>
        )}
        <Timeline detail={detail} />
        {/* Decided 22/12/2026 (owner, replacing 09/12/2026): read how the customer was cared for, then comment */}
        <CommentsPanel detail={detail} />
      </div>
      <div className={cn('@container/work', COLUMN)}>
        <DetailPanel title={t('leads.info')}>
          {/* Decided 20/12/2026 (owner, replacing 17/12/2026): the customer described, changed in place, first of the facts */}
          <FactGroup title={t('leads.description')}>
            <LeadDescription leadId={lead.id} name={lead.fullName} value={lead.description} images={detail.descriptionImages} canEdit={canWork} />
          </FactGroup>
          <FactGroup title={t('leads.infoContact')}>
            <Fact label={t('leads.phone')} value={lead.phone && <span className="tabular-nums">{lead.phone}</span>} />
            <Fact label={t('leads.dob')} value={showDate(lead.dob)} />
            <Fact label={t('agents.gender')} value={lead.gender} />
            {!lead.provinceCode && lead.province && <Fact label={t('leads.provinceOld')} value={lead.province} />}
            <Fact wide label={t('leads.email')} value={lead.email} />
            {/* Decided 26/11/2026: the place by its current names; an older typed province shows as written */}
            <Fact wide label={t('leads.address')} value={[lead.addressLine, lead.wardName, lead.provinceName].filter(Boolean).join(', ') || null} />
          </FactGroup>
          <FactGroup title={t('leads.infoOrigin')}>
            <Fact label={t('leads.source')} value={<OptionLabel label={lead.source} icon={catalogue.icon('source', lead.source)} />} />
            <Fact label={t('leads.file.phoneSource')} value={lead.phoneSource ? catalogue.label('phone_source', lead.phoneSource) : t('leads.noPhoneSource')} />
            <Fact label={t('leads.campaign')} value={campaign?.name} />
            <Fact label={t('leads.leadDate')} value={showDate(lead.leadDate)} />
            {/* Decided 17/12/2026 (owner): "Ghi chú tư vấn" leaves the page, the description below takes its place */}
          </FactGroup>
          <FactGroup title={t('leads.infoContacts')}>
            <Fact label={t('leads.firstContact')} value={lead.firstContactAt ? formatDateTime(lead.firstContactAt) : null} />
            <Fact label={t('leads.lastContact')} value={lead.lastContactAt ? formatDateTime(lead.lastContactAt) : null} />
          </FactGroup>
          <FactGroup title={t('leads.infoMore')}>
          {/* TENANT-5: the catalogue product, next to what was written freely (an import, the public form) */}
          {lead.productCode && (
            <Fact
              wide
              label={t('leads.productInterest')}
              value={
                <Link to={`/products/${encodeURIComponent(lead.productCode)}`} className="text-primary hover:underline">
                  {lead.productName ?? lead.productCode}
                </Link>
              }
            />
          )}
          {lead.productInterest && <LongFact label={lead.productCode ? t('leads.productNote') : t('leads.product')} value={lead.productInterest} />}
          {lead.extraInfo && <LongFact label={t('leads.extraInfo')} value={lead.extraInfo} />}
          {/* From a GA's file ("XỬ LÝ SAU", "CDYT"), shown when there is something (decided 25/11/2026) */}
          {lead.followUp10d && <LongFact label={t('leads.followUp10d')} value={lead.followUp10d} />}
          {lead.followUp15d && <LongFact label={t('leads.followUp15d')} value={lead.followUp15d} />}
          {lead.followUp20d && <LongFact label={t('leads.followUp20d')} value={lead.followUp20d} />}
          {lead.handlingNote && <LongFact label={t('leads.handlingNote')} value={lead.handlingNote} />}
          {lead.cdytStats && <LongFact label={t('leads.cdytStats')} value={lead.cdytStats} />}
          {lead.cdytProfile && <LongFact label={t('leads.cdytProfile')} value={lead.cdytProfile} />}
          {lead.applicationNo && <Fact label={t('leads.applicationNo')} value={lead.applicationNo} />}
          {lead.policyNo && <Fact label={t('leads.policyNo')} value={lead.policyNo} />}
          </FactGroup>
        </DetailPanel>
      </div>
      </div>
    </Container>
  )
}

const taskSchema = z.object({
  title: requiredText(200),
  dueAt: z.string().min(1, t('validation.required')),
})
type TaskValues = z.infer<typeof taskSchema>

/** TASK-2 */
function TaskForm({ leadId, task, onClose }: { leadId: string; task?: LeadTask; onClose: () => void }) {
  const refresh = useRefresh(leadId)
  const form = useForm<TaskValues>({ resolver: zodResolver(taskSchema), defaultValues: { title: task?.title ?? '', dueAt: toLocalInput(task?.dueAt) } })
  const save = useMutation({
    mutationFn: ({ title, dueAt }: TaskValues) => {
      const body = { title, dueAt: fromLocalInput(dueAt) }
      return task ? api.patch(`/leads/${leadId}/tasks/${task.id}`, body) : api.post(`/leads/${leadId}/tasks`, body)
    },
    onSuccess: async (_, { title }) => {
      await refresh()
      toast.success(t(task ? 'toast.taskUpdated' : 'toast.taskAdded', { title }))
      onClose()
    },
  })
  const { errors } = form.formState
  return (
    <DialogForm onSubmit={form.handleSubmit((values) => save.mutate(values))} onCancel={onClose} submitLabel={t('common.save')} pending={save.isPending} error={save.isError ? errorMessage(save.error) : undefined}>
      <Field label={t('leads.taskTitle')} htmlFor="task-title" required error={errors.title?.message}>
        <Input id="task-title" placeholder={t('leads.taskPlaceholder')} aria-invalid={!!errors.title} {...form.register('title')} />
      </Field>
      <Field label={t('leads.taskDue')} htmlFor="task-due" required error={errors.dueAt?.message}>
        <Input id="task-due" type="datetime-local" aria-invalid={!!errors.dueAt} {...form.register('dueAt')} />
      </Field>
    </DialogForm>
  )
}

function TasksTab({ detail }: { detail: LeadDetail }) {
  // Decided 26/11/2026: the assignee and the lead's supporters share its tasks
  const { lead, tasks, canContribute: canWork } = detail
  const refresh = useRefresh(lead.id)
  const [editing, setEditing] = useState<LeadTask | 'new' | null>(null)
  const toggle = useMutation({
    mutationFn: (task: LeadTask) => api.patch(`/leads/${lead.id}/tasks/${task.id}`, { done: task.status !== 'DONE' }),
    onSuccess: async (_, task) => {
      await refresh()
      if (task.status === 'DONE') toast.info(t('toast.taskReopened', { title: task.title }))
      else toast.success(t('toast.taskDone', { title: task.title }))
    },
    onError: (error) => toast.error(t('toast.taskToggleFailed'), errorMessage(error)),
  })
  const [now] = useState(() => Date.now())
  // Decided 29/11/2026: what is still to do, apart from what is done or cancelled
  const open = tasks.filter((task) => task.status === 'OPEN')
  const closed = tasks.filter((task) => task.status !== 'OPEN')
  const row = (task: LeadTask) => {
    const done = task.status !== 'OPEN'
    const overdue = !done && new Date(task.dueAt).getTime() < now
    return (
      <li key={task.id} className="flex items-center gap-3 px-4 py-3 sm:px-5">
        <Checkbox aria-label={task.title} checked={task.status === 'DONE'} disabled={!canWork || toggle.isPending || task.status === 'CANCELLED'} onChange={() => toggle.mutate(task)} />
        {/* Decided 29/11/2026: the due date on the title's line, in a column of its own */}
        <span className="flex min-w-0 flex-1 flex-col gap-x-4 gap-y-0.5 sm:flex-row sm:items-center">
          <span className="min-w-0 flex-1">
            <TruncatedText text={task.title} className={cn('text-caption', done ? 'text-ink-meta line-through' : 'font-medium text-ink')} />
            {task.doneAt && <span className="block text-caption text-ink-meta">{t('leads.taskDone', { name: detail.userNames[task.doneBy ?? ''] ?? '-' })}</span>}
          </span>
          <span className={cn('inline-flex flex-none items-center gap-1.5 text-caption whitespace-nowrap tabular-nums sm:w-36', overdue ? 'text-alert' : 'text-ink-meta')}>
            <CalendarClock aria-hidden size={14} className="flex-none" />
            {formatDateTime(task.dueAt)}
          </span>
        </span>
        <span className="hidden flex-none flex-wrap justify-end gap-1 sm:flex">
          {overdue && <Badge tone="danger" icon={AlarmClock}>{t('leads.taskOverdue')}</Badge>}
          {task.status === 'CANCELLED' && <Badge tone="muted">{t('tasks.status.CANCELLED')}</Badge>}
          <Badge tone="muted">{tDynamic(`taskSource.${task.source}`, task.source)}</Badge>
        </span>
        {overdue && <span className="sm:hidden"><Badge tone="danger">{t('leads.taskOverdue')}</Badge></span>}
        {canWork && !done && (
          <Button variant="ghost" aria-label={t('leads.editTaskNamed', { title: task.title })} onClick={() => setEditing(task)}>
            <Pencil aria-hidden size={16} />
          </Button>
        )}
      </li>
    )
  }
  return (
    <Container className="grid gap-6 pb-8 [&>*]:min-w-0">
      <DetailPanel
        title={t('leads.tasksOpen', { count: open.length })}
        action={
          canWork && (
            <Button variant="secondary" onClick={() => setEditing('new')}>
              <Plus aria-hidden size={16} />
              {t('leads.addTask')}
            </Button>
          )
        }
      >
        {open.length === 0 ? <p className="px-4 py-6 text-center text-caption text-ink-meta sm:px-5">{t('leads.noTasks')}</p> : <ul className="divide-y divide-band">{open.map(row)}</ul>}
      </DetailPanel>
      {closed.length > 0 && (
        <DetailPanel title={t('leads.tasksClosed', { count: closed.length })}>
          <ul className="divide-y divide-band">{closed.map(row)}</ul>
        </DetailPanel>
      )}
      <Dialog title={editing === 'new' ? t('leads.addTask') : t('leads.editTask')} open={editing !== null} onClose={() => setEditing(null)}>
        {editing !== null && <TaskForm leadId={lead.id} task={editing === 'new' ? undefined : editing} onClose={() => setEditing(null)} />}
      </Dialog>
    </Container>
  )
}

/** Handed over without a single contact: a sign the lead was left alone (LEAD-28). */
const handoverAbandoned = (row: LeadDetail['handovers'][number]) => row.to !== null && row.contacts === 0
const handoverTone = (row: LeadDetail['handovers'][number]) => (handoverAbandoned(row) ? 'text-alert' : '')

/** LEAD-28 "Lịch sử phụ trách": who held the lead and what they did with it. */
function Handovers({ detail }: { detail: LeadDetail }) {
  if (detail.handovers.length === 0) return null
  return (
    <section className="mb-6">
      <h2 className="mb-2 text-subhead text-ink">{t('leads.handovers')}</h2>
      <DataTable<LeadDetail['handovers'][number]>
        rows={detail.handovers}
        rowKey={(row) => `${row.agentCode}-${row.from}`}
        minWidth={720}
        fill={false}
        columns={[
          {
            key: 'agent',
            title: t('leads.handoverAgent'),
            width: 240,
            ellipsis: true,
            render: (_value, row) => (
              <span className={handoverTone(row)} title={row.name ?? row.agentCode}>
                {row.name ? `${row.name} (${row.agentCode})` : row.agentCode}
              </span>
            ),
          },
          { key: 'from', title: t('leads.handoverFrom'), width: 130, className: 'whitespace-nowrap', render: (_value, row) => <span className={handoverTone(row)}>{formatDate(row.from)}</span> },
          {
            key: 'to',
            title: t('leads.handoverTo'),
            width: 150,
            className: 'whitespace-nowrap',
            render: (_value, row) => <span className={handoverTone(row)}>{row.to ? formatDate(row.to) : t('leads.handoverCurrent')}</span>,
          },
          {
            key: 'days',
            title: t('leads.handoverDays'),
            width: 140,
            align: 'right',
            className: 'tabular-nums',
            render: (_value, row) => <span className={handoverTone(row)}>{t('leads.handoverDaysValue', { count: row.days })}</span>,
          },
          {
            key: 'contacts',
            title: t('leads.handoverContacts'),
            width: 130,
            align: 'right',
            className: 'tabular-nums',
            render: (_value, row) => (
              <span className={handoverTone(row)} title={handoverAbandoned(row) ? t('leads.handoverNoContact') : undefined}>
                {row.contacts}
              </span>
            ),
          },
        ]}
      />
    </section>
  )
}

function HistoryTab({ detail }: { detail: LeadDetail }) {
  const catalogue = useLeadOptions()
  // TENANT-5: product codes in the history show as names when the catalogue knows them
  const products = useQuery(queries.products())
  const productNames = new Map((products.data?.items ?? []).map((product) => [product.productCode, product.productName]))
  if (detail.lead.productCode && detail.lead.productName) productNames.set(detail.lead.productCode, detail.lead.productName)
  const value = (field: string, raw: string | null) => (field === 'productCode' && raw !== null ? (productNames.get(raw) ?? raw) : historyValue(field, raw, detail.agentNames, catalogue))
  if (detail.history.length === 0 && detail.handovers.length === 0) {
    return (
      <Container className="pb-8">
        <EmptyState>{t('leads.noHistory')}</EmptyState>
      </Container>
    )
  }
  return (
    <Container className="pb-8">
      <LeadAssignmentLog detail={detail} />
      <Handovers detail={detail} />
      {detail.history.length > 0 && (
      <section>
      <h2 className="mb-2 text-subhead text-ink">{t('leads.changes')}</h2>
      <DataTable<LeadDetail['history'][number]>
        rows={detail.history}
        rowKey="id"
        minWidth={820}
        fill={false}
        columns={[
          { key: 'at', title: t('leads.at'), width: 152, className: 'whitespace-nowrap text-ink-meta', render: (_value, row) => formatDateTime(row.changedAt) },
          { key: 'field', title: t('leads.field'), width: 160, render: (_value, row) => tDynamic(`historyField.${row.field}`, row.field) },
          { key: 'oldValue', title: t('leads.oldValue'), width: 220, ellipsis: { showTitle: false }, render: (_value, row) => value(row.field, row.oldValue) },
          {
            key: 'newValue',
            title: t('leads.newValue'),
            width: 220,
            ellipsis: true,
            render: (_value, row) => (
              <span title={row.note ?? undefined}>
                {value(row.field, row.newValue)}
                {row.note && <span className="block truncate text-ink-meta">{row.note}</span>}
              </span>
            ),
          },
          {
            key: 'changedBy',
            title: t('leads.changedBy'),
            width: 180,
            ellipsis: true,
            render: (_value, row) => (
              <>
                {row.changedBy ? (detail.userNames[row.changedBy] ?? '-') : t('leads.bySystem')}
                {row.imported && <span className="ml-1 text-ink-meta">{t('leads.viaImport')}</span>}
              </>
            ),
          },
        ]}
      />
      </section>
      )}
    </Container>
  )
}

// Decided 09/12/2026: the comments are under "Thông tin" (`CommentsPanel`), not a tab
// Decided 17/12/2026 (owner): each tab has an icon, and a count only when it holds something
const TABS: { key: 'info' | 'tasks' | 'support' | 'history' | 'link'; label: MessageKey; icon: LucideIcon }[] = [
  { key: 'info', label: 'leads.tabInfo', icon: LayoutGrid },
  { key: 'tasks', label: 'leads.tabTasks', icon: ListChecks },
  // Decided 26/11/2026: who helps with the lead, without seeing its phone
  { key: 'support', label: 'leads.tabSupport', icon: Handshake },
  { key: 'history', label: 'leads.tabHistory', icon: History },
  // LEAD-32
  { key: 'link', label: 'leads.tabLink', icon: Link2 },
]

/** How many things a tab holds: open tasks, supporters, the linked client. */
function tabCount(key: (typeof TABS)[number]['key'], detail: LeadDetail): number | undefined {
  if (key === 'tasks') return detail.tasks.filter((task) => task.status === 'OPEN').length
  if (key === 'support') return detail.supporters.length
  if (key === 'link') return detail.link ? 1 : 0
  return undefined
}

export function LeadDetailPage() {
  const { id = '' } = useParams()
  const url = useUrlState()
  const lead = useQuery(queries.lead(id))
  const [assigning, setAssigning] = useState(false)
  const navigate = useNavigate()
  const { data: me } = useMe()
  // Decided 22/12/2026 (owner): back to the list the lead was opened from, or the one that holds it
  const home = useLeadHome(me) ?? { to: '/leads', pool: false }
  // Who sees the pool keeps the lead on screen after dropping it
  const seesPool = hasRole(me, 'GAD') || hasPermission(me, 'leads.manage')
  const tab = url.oneOf('tab', ['tasks', 'support', 'history', 'link']) || 'info'
  useSelectedTabInView(tab, !!lead.data)
  // A comment notice links to `?tab=comments` (also in notices sent before 09/12/2026): open
  // "Thông tin" and bring the comments into view
  const toComments = url.get('tab') === 'comments'
  useEffect(() => {
    if (toComments && lead.data) document.getElementById('lead-comments')?.scrollIntoView({ block: 'start' })
  }, [toComments, lead.data])
  const editing = url.get('edit') === '1'
  const dialog = url.oneOf('dialog', ['delete', 'merge'])

  if (lead.isPending) return <Spinner />
  if (lead.isError) {
    return (
      <Container className="py-6">
        <Alert>{errorMessage(lead.error)}</Alert>
        <Link to={home.to} className="mt-4 inline-block text-link text-primary hover:underline">
          {t(home.pool ? 'leads.backToPool' : 'leads.back')}
        </Link>
      </Container>
    )
  }
  const { data } = lead
  const { lead: info, assignee, campaign } = data
  // A phone that is shown whole can be called
  const canCall = !!info.phone && !info.phone.includes('*')

  return (
    <>
      <Container className="flex-none pt-2 pb-4">
        <Link to={home.to} className="inline-flex items-center gap-1 text-caption text-primary hover:underline">
          <ArrowLeft aria-hidden size={14} />
          {t(home.pool ? 'leads.backToPool' : 'leads.back')}
        </Link>
        <div className="mt-2 flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <h1 className="flex flex-wrap items-center gap-2 text-page-title text-ink">
              {info.fullName}
              {/* Decided 16/12/2026 (owner, lead page layout A): stage, need and care read from the steps and
                  tiles below; the name keeps what says who the lead is and what is late */}
              {info.origin === 'FC_OWN' && <Badge tone="muted" icon={UserRound}>{t('leads.badgeOwn')}</Badge>}
              {info.isNew && <Badge tone="info" icon={UserPlus}>{t('leads.badgeNew')}</Badge>}
              {/* Decided 20/12/2026 (owner): a lead given out again after "Chốt xịt" says so on its name */}
              {info.droppedAt && info.careStatus !== 'DROPPED' && (
                <Badge tone="danger" icon={CircleX} title={t('leads.badgeOnceDroppedHint', { date: formatDate(info.droppedAt) })}>
                  {t('leads.badgeOnceDropped')}
                </Badge>
              )}
              {info.overdue && <OverdueBadge assignedAt={info.assignedAt} />}
            </h1>
            <div className="mt-1 flex flex-wrap items-center gap-x-1 text-caption text-ink-meta">
              <PhoneLine phone={info.phone} name={info.fullName} label={false} />
              <span>
                · {assignee ? `${assignee.name ?? assignee.agentCode} (${assignee.agentCode})` : t('leads.unassigned')} · {info.source}
                {campaign && ` · ${campaign.name}`}
              </span>
            </div>
          </div>
          {(data.canWork || data.canAssign || canCall) && (
            <span className="flex flex-wrap items-center gap-2">
              {/* Decided 16/12/2026 (owner): call the customer from the phone this browser runs on */}
              {canCall && (
                <LinkButton href={`tel:${info.phone}`} variant="secondary">
                  <Phone aria-hidden className="size-4" />
                  {t('leads.call')}
                </LinkButton>
              )}
              {/* Decided 17/12/2026 (owner): recording a care is the page's main action */}
              {(data.canNote || data.supporting) && (
                <Button onClick={() => url.set({ care: info.id }, { push: true })}>
                  <Plus aria-hidden className="size-4" />
                  {t('leadCare.add')}
                </Button>
              )}
              {/* Decided 29/11/2026: editing the lead sits with the page's other actions, by its name */}
              {data.canWork && (
                <Button variant="secondary" onClick={() => url.set({ edit: 1 }, { push: true })}>
                  {t('leads.editLead')}
                </Button>
              )}
              {data.canAssign && (
                <Button variant="secondary" onClick={() => setAssigning(true)}>
                  {t('leads.assign')}
                </Button>
              )}
              {/* LEAD-40, LEAD-41: for whoever manages leads */}
              {data.canManage && (
                <RowMenu
                  label={t('common.more')}
                  items={[
                    { label: t('leads.merge'), onSelect: () => url.set({ dialog: 'merge' }, { push: true }) },
                    { label: t('leads.delete'), danger: true, onSelect: () => url.set({ dialog: 'delete' }, { push: true }) },
                  ]}
                />
              )}
            </span>
          )}
        </div>
        {/* Decided 16/12/2026 (owner, lead page layout A): where the lead stands, at the top of every tab */}
        <div className="mt-3 flex flex-col gap-2">
          <LeadStageSteps
            stage={info.stage}
            lostFrom={(data.history.find((row) => row.field === 'stage' && row.newValue === 'LOST')?.oldValue as LeadStage | undefined) ?? null}
          />
          <LeadStatusTiles detail={data} onEdit={data.canWork ? () => url.set({ status: info.id }, { push: true }) : undefined} />
        </div>
      </Container>

      <Container className="flex-none">
        <TabBar
          label={info.fullName}
          value={tab}
          onValueChange={(key) => url.set({ tab: key === 'info' ? null : key })}
          items={TABS.map((item) => ({ value: item.key, label: t(item.label), icon: item.icon, count: tabCount(item.key, data) }))}
        />
      </Container>

      <CareLogDialog leadId={url.get('care') || null} onClose={() => url.set({ care: null })} />
      {tab === 'info' && <InfoTab detail={data} />}
      {tab === 'tasks' && <TasksTab detail={data} />}
      {tab === 'support' && <SupportTab detail={data} />}
      {tab === 'history' && <HistoryTab detail={data} />}
      {tab === 'link' && <LeadLinkTab detail={data} />}

      {data.canWork && (
        <LeadStatusDialog
          leadId={url.get('status') === info.id ? info.id : null}
          onClose={() => url.set({ status: null })}
          onWon={(id) => url.set({ status: null, convert: id })}
          onCare={(id) => url.set({ status: null, care: id })}
          onReleased={seesPool ? undefined : () => navigate(home.to)}
        />
      )}
      <LeadConvertDialog leadId={url.get('convert') || null} onClose={() => url.set({ convert: null })} />
      <Dialog size="xl" title={t('leads.editTitle')} open={editing && data.canWork} onClose={() => url.set({ edit: null })}>
        {editing && data.canWork && <EditLeadForm detail={data} onClose={() => url.set({ edit: null })} />}
      </Dialog>
      <Dialog title={t('leads.deleteTitle', { name: info.fullName })} open={dialog === 'delete' && data.canManage} onClose={() => url.set({ dialog: null })}>
        {dialog === 'delete' && data.canManage && <DeleteLeadForm lead={info} onClose={() => url.set({ dialog: null })} />}
      </Dialog>
      <Dialog title={t('leads.mergeTitle', { name: info.fullName })} open={dialog === 'merge' && data.canManage} onClose={() => url.set({ dialog: null })}>
        {dialog === 'merge' && data.canManage && <MergeLeadForm lead={info} onClose={() => url.set({ dialog: null })} />}
      </Dialog>
      <LeadAssignDialog leadIds={[info.id]} allowUnassign={data.canManage} open={assigning} onClose={() => setAssigning(false)} onDone={() => setAssigning(false)} />
    </>
  )
}
