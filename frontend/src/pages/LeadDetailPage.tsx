import { zodResolver } from '@hookform/resolvers/zod'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { AlarmClock, ArrowLeft, CalendarClock, ChevronDown, Flag, Pencil, Plus, UserPlus, UserRound } from 'lucide-react'
import { Children, useState } from 'react'
import type { ReactNode } from 'react'
import { Controller, useForm } from 'react-hook-form'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { z } from 'zod'
import { CommentThread } from '../components/CommentThread'
import { DataTable } from '../components/DataTable'
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/shadcn/collapsible'
import { cn } from '@/lib/utils'
import { LeadAssignDialog } from '../components/LeadAssignDialog'
import { DeleteLeadForm, MergeLeadForm } from '../components/LeadRemoval'
import { LeadLinkTab } from '../components/LeadClientLink'
import { SupportTab } from '../components/LeadSupporters'
import { NoteComposer, } from '../components/NoteComposer'
import { OptionPicker } from '../components/OptionPicker'
import { PlaceFields } from '../components/PlaceFields'
import { ProductPicker } from '../components/ProductPicker'
import { hasPermission, hasRole } from '../auth/access'
import { useMe } from '../auth/useMe'
import { Alert, Badge, Button, ConfirmDialog, Container, Dialog, EmptyState, RowMenu, TruncatedText, Field, FormError, Input, Notice, NotSet, Select, Spinner, WIDE_FORM_GRID, TabBar, Textarea, Checkbox, DialogForm } from '../components/ui'
import { formatDate, formatDateTime, t, tDynamic } from '../i18n'
import type { MessageKey } from '../i18n'
import { api, ApiError, errorField, errorMessage } from '../lib/api'
import { careIcon, careTone, fromLocalInput, historyValue, interestIcon, interestTone, showDate, toLocalInput } from '../lib/leadLabels'
import { keys, queries } from '../lib/queries'
import { toast } from '../lib/toast'
import { useLeadOptions } from '../lib/leadOptions'
import { LEAD_WORK_STAGES } from '../lib/types'
import type { LeadOption, LeadOptionKind } from '../lib/types'
import type { LeadDetail, LeadTask } from '../lib/types'
import { useSelectedTabInView } from '../lib/useSelectedTabInView'
import { useUrlState } from '../lib/useUrlState'
import { CONTACT_HIDDEN, optionalBirthDate, optionalEmail, optionalText, phoneField, requiredText } from '../lib/validation'
import { OptionLabel } from '../components/OptionIcon'

function useRefresh(id: string) {
  const queryClient = useQueryClient()
  return () => queryClient.invalidateQueries({ queryKey: keys.leads }).then(() => queries.lead(id))
}

const FACT_ROW = 'grid grid-cols-[8.5rem_1fr] gap-3 border-b border-band px-4 py-2.5 text-caption last:border-b-0 sm:grid-cols-[10rem_1fr] sm:px-5'

function Fact({ label, value }: { label: string; value?: ReactNode }) {
  return (
    <div className={FACT_ROW}>
      <dt className="text-ink-meta">{label}</dt>
      <dd className="min-w-0 break-words whitespace-pre-line text-ink-body">{value === null || value === undefined || value === '' ? <NotSet /> : value}</dd>
    </div>
  )
}

/**
 * One group of facts under a band with its name, which folds the group away (decided 29/11/2026).
 * Every group starts open; a group with nothing in it is left out.
 */
function FactGroup({ title, children }: { title: string; children: ReactNode }) {
  if (Children.toArray(children).length === 0) return null
  return (
    <Collapsible defaultOpen className="group/facts border-b border-band last:border-b-0">
      <h3>
        <CollapsibleTrigger className="flex min-h-11 w-full cursor-pointer items-center justify-between gap-3 bg-chrome px-4 py-2.5 text-left text-link font-medium text-ink transition-colors duration-200 ease-out hover:text-primary group-data-[state=open]/facts:border-b group-data-[state=open]/facts:border-band motion-reduce:transition-none sm:px-5">
          {title}
          <ChevronDown aria-hidden size={18} className="flex-none text-ink-meta transition-transform duration-200 ease-out group-data-[state=closed]/facts:-rotate-90 motion-reduce:transition-none" />
        </CollapsibleTrigger>
      </h3>
      <CollapsibleContent asChild>
        <dl>{children}</dl>
      </CollapsibleContent>
    </Collapsible>
  )
}

/** A section of the lead page: its title (and action) above, the content in a frame below. */
function DetailPanel({ title, action, children }: { title: string; action?: ReactNode; children: ReactNode }) {
  return (
    <section>
      <div className="mb-2 flex min-h-9 items-center justify-between gap-3">
        <h2 className="text-subhead text-ink">{title}</h2>
        {action}
      </div>
      <div className="overflow-hidden rounded-lg border border-band bg-canvas">{children}</div>
    </section>
  )
}

const editSchema = z.object({
  fullName: requiredText(200),
  // PDP-3: someone who does not look after the lead sees its contact data masked and cannot change it
  phone: phoneField.or(z.literal(CONTACT_HIDDEN)),
  dob: optionalBirthDate,
  // Decided 26/11/2026: the province and commune after 1/7/2025, and the street address
  provinceCode: z.string(),
  wardCode: z.string(),
  addressLine: optionalText(300),
  email: optionalEmail.or(z.literal(CONTACT_HIDDEN)),
  // OPT-3: a typed value may become a catalogue label; an older, longer one is only sent back unchanged
  source: requiredText(200),
  campaignId: z.string(),
  // TENANT-5: a shown product of the catalogue, or the one the lead already has
  productCode: z.string(),
  // Decided 03/12/2026: the lead file's "NGUỒN SĐT" and "TIẾN ĐỘ TƯ VẤN TVV"
  phoneSource: optionalText(200),
  progressNote: optionalText(4000),
})
type EditValues = z.infer<typeof editSchema>
const EDIT_ERRORS = { invalid_phone: 'phone', phone_exists: 'phone', unknown_option: 'source', unknown_product: 'productCode', unknown_place: 'wardCode' } as const

/** LEAD-8: source and campaign are shown for lead managers only. */
function EditLeadForm({ detail, onClose }: { detail: LeadDetail; onClose: () => void }) {
  const queryClient = useQueryClient()
  const refresh = useRefresh(detail.lead.id)
  const { lead, canManage } = detail
  const facets = useQuery(queries.leadFacets())
  const catalogue = useLeadOptions()
  const form = useForm<EditValues>({
    resolver: zodResolver(editSchema),
    mode: 'onTouched',
    defaultValues: {
      fullName: lead.fullName,
      phone: lead.phone,
      dob: lead.dob ?? '',
      provinceCode: lead.provinceCode ?? '',
      wardCode: lead.wardCode ?? '',
      addressLine: lead.addressLine ?? '',
      email: lead.email ?? '',
      // The field shows the GA's label; the API finds the source by label or code
      source: catalogue.label('source', lead.source),
      campaignId: lead.campaignId ?? '',
      productCode: lead.productCode ?? '',
      phoneSource: lead.phoneSource ?? '',
      progressNote: lead.progressNote ?? '',
    },
  })
  const { errors, dirtyFields } = form.formState
  const sourceChanged = !!dirtyFields.source
  // PDP-3 (03/12/2026): only the lead's agent sees its contact data; for anyone else it is read only
  const hidden = { phone: lead.phone === CONTACT_HIDDEN, email: lead.email === CONTACT_HIDDEN, address: lead.addressLine === CONTACT_HIDDEN }
  const save = useMutation({
    mutationFn: ({ phone, dob, provinceCode, wardCode, addressLine, email, source, campaignId, productCode, phoneSource, progressNote, ...rest }: EditValues) =>
      api.patch(`/leads/${lead.id}`, {
        ...rest,
        // Contact data goes back only when changed, so a masked value is never saved over the real one
        ...(dirtyFields.phone && { phone }),
        dob: dob || null,
        // Sent only when changed, so an older typed province stays until a province is chosen
        ...((dirtyFields.provinceCode || dirtyFields.wardCode) && { provinceCode: provinceCode || null, wardCode: wardCode || null }),
        ...(dirtyFields.addressLine && { addressLine: addressLine || null }),
        ...(dirtyFields.email && { email: email || null }),
        // Sent only when changed; null clears it
        ...(dirtyFields.productCode && { productCode: productCode || null }),
        ...(dirtyFields.phoneSource && { phoneSource: phoneSource || null }),
        ...(dirtyFields.progressNote && { progressNote: progressNote || null }),
        // An untouched source is left out, so a lead keeps one the GA has since hidden (OPT-8)
        ...(canManage && { ...(sourceChanged && { source }), campaignId: campaignId || null }),
      }),
    onSuccess: async () => {
      // OPT-13: a typed source has joined the GA's list
      await Promise.all([refresh(), queryClient.invalidateQueries({ queryKey: keys.leadOptions })])
      toast.success(t('toast.leadUpdated', { name: lead.fullName }))
      onClose()
    },
    onError: (error) => {
      const field = errorField(error, EDIT_ERRORS)
      if (field) form.setError(field, { message: errorMessage(error) })
    },
  })
  return (
    <DialogForm onSubmit={form.handleSubmit((values) => save.mutate(values))} onCancel={onClose} submitLabel={t('common.save')} pending={save.isPending} error={save.isError && !errorField(save.error, EDIT_ERRORS) ? errorMessage(save.error) : undefined}>
      <div className={WIDE_FORM_GRID}>
        <Field label={t('leads.fullName')} htmlFor="edit-name" required error={errors.fullName?.message}>
          <Input id="edit-name" placeholder={t('placeholder.name')} aria-invalid={!!errors.fullName} {...form.register('fullName')} />
        </Field>
        <Field label={t('leads.phone')} htmlFor="edit-phone" required error={errors.phone?.message} hint={hidden.phone ? t('leads.contactHidden') : undefined}>
          <Input id="edit-phone" placeholder={t('agents.phonePlaceholder')} readOnly={hidden.phone} aria-invalid={!!errors.phone} {...form.register('phone')} />
        </Field>
        <Field label={t('leads.email')} htmlFor="edit-email" error={errors.email?.message} hint={hidden.email ? t('leads.contactHidden') : undefined}>
          <Input id="edit-email" type={hidden.email ? 'text' : 'email'} placeholder={t('placeholder.email')} readOnly={hidden.email} aria-invalid={!!errors.email} {...form.register('email')} />
        </Field>
        <Field label={t('leads.dob')} htmlFor="edit-dob" error={errors.dob?.message}>
          <Input id="edit-dob" type="date" min="1900-01-01" aria-invalid={!!errors.dob} {...form.register('dob')} />
        </Field>
        <PlaceFields control={form.control} setValue={form.setValue} errors={errors} idPrefix="edit" addressHidden={hidden.address} />
        <Field label={t('leads.productInterest')} htmlFor="edit-product" error={errors.productCode?.message}>
          <Controller
            control={form.control}
            name="productCode"
            render={({ field, fieldState }) => (
              <ProductPicker
                ref={field.ref}
                id="edit-product"
                label={t('leads.productInterest')}
                emptyLabel={t('leads.noProduct')}
                value={field.value}
                onChange={field.onChange}
                onBlur={field.onBlur}
                invalid={fieldState.invalid}
                kept={lead.productCode ? { code: lead.productCode, name: lead.productName ?? lead.productCode } : null}
              />
            )}
          />
        </Field>
        <Field label={t('leads.file.phoneSource')} htmlFor="edit-phone-source" error={errors.phoneSource?.message}>
          <Controller
            control={form.control}
            name="phoneSource"
            render={({ field, fieldState }) => (
              <OptionPicker ref={field.ref} kind="phone_source" id="edit-phone-source" label={t('leads.file.phoneSource')} maxLength={200} placeholder={t('placeholder.phoneSource')} emptyLabel={t('leads.noPhoneSource')} value={field.value ?? ''} onChange={(next) => field.onChange(next)} onBlur={field.onBlur} invalid={fieldState.invalid} />
            )}
          />
        </Field>
        {canManage && (
          <>
            <Field label={t('leads.source')} htmlFor="edit-source" required error={errors.source?.message}>
              <Controller
                control={form.control}
                name="source"
                render={({ field, fieldState }) => (
                  <OptionPicker ref={field.ref} kind="source" pickOnly id="edit-source" label={t('leads.source')} maxLength={60} placeholder={t('leads.sourcePlaceholder')} value={field.value} onChange={(next) => field.onChange(next)} onBlur={field.onBlur} invalid={fieldState.invalid} />
                )}
              />
            </Field>
            <Field label={t('leads.campaign')} htmlFor="edit-campaign">
              <Select id="edit-campaign" {...form.register('campaignId')}>
                <option value="">{t('leads.noCampaign')}</option>
                {facets.data?.campaigns.map((campaign) => (
                  <option key={campaign.id} value={campaign.id}>
                    {campaign.name}
                  </option>
                ))}
              </Select>
            </Field>
          </>
        )}
        <div className="sm:col-span-2 md:col-span-3">
          <Field label={t('leads.file.progress')} htmlFor="edit-progress" error={errors.progressNote?.message}>
            <Textarea id="edit-progress" rows={4} maxLength={4000} placeholder={t('placeholder.progressNote')} aria-invalid={!!errors.progressNote} {...form.register('progressNote')} />
          </Field>
        </div>
      </div>
    </DialogForm>
  )
}

/** OPT-8: a picker offers the shown values, plus the hidden one this lead still carries. */
function choicesFor(catalogue: ReturnType<typeof useLeadOptions>, kind: LeadOptionKind, current?: string | null): LeadOption[] {
  const shown = catalogue.active(kind)
  if (!current || shown.some((option) => option.code === current)) return shown
  const kept = catalogue.all(kind).find((option) => option.code === current)
  return kept ? [...shown, kept] : shown
}

/** Section 16.4: the status box. It only sends what changed, so an unrelated lock cannot get in the way. */
function StatusForm({ detail }: { detail: LeadDetail }) {
  const refresh = useRefresh(detail.lead.id)
  const { data: me } = useMe()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  // Who sees the pool keeps the lead on screen after dropping it
  const seesPool = hasRole(me, 'GAD') || hasPermission(me, 'leads.manage')
  const catalogue = useLeadOptions()
  const { lead, interestLocked } = detail
  const initial = {
    interest: lead.interest ?? '',
    careStatus: lead.careStatus ?? '',
    stage: lead.stage,
    lostReason: lead.lostReason ?? '',
    applicationNo: lead.applicationNo ?? '',
    policyNo: lead.policyNo ?? '',
    nextActionAt: toLocalInput(lead.nextActionAt),
  }
  const [values, setValues] = useState(initial)
  const set = (patch: Partial<typeof initial>) => setValues((current) => ({ ...current, ...patch }))
  const changedKeys = (Object.keys(initial) as (keyof typeof initial)[]).filter((key) => values[key] !== initial[key])

  const save = useMutation({
    mutationFn: () => {
      const body: Record<string, unknown> = {}
      for (const key of changedKeys) {
        if (key === 'nextActionAt') body[key] = values[key] ? fromLocalInput(values[key]) : null
        else body[key] = values[key] || null
      }
      return api.patch<{ released?: boolean }>(`/leads/${lead.id}`, body)
    },
    onSuccess: async (result) => {
      // Decided 27/11/2026: a dropped lead goes back to the pool; its agent no longer sees it
      if (result.released && !seesPool) {
        toast.info(t('toast.leadReleased', { name: lead.fullName }), t('toast.leadReleasedDetail'))
        await queryClient.invalidateQueries({ queryKey: keys.leads })
        void navigate('/leads')
        return
      }
      await refresh()
      if (result.released) toast.info(t('toast.leadReleased', { name: lead.fullName }), t('toast.leadReleasedDetail'))
      else if (values.careStatus !== initial.careStatus) toast.success(t('toast.careChanged', { value: catalogue.label('care_status', values.careStatus) }))
      else if (values.interest !== initial.interest) toast.success(t('toast.interestChanged', { value: catalogue.label('interest', values.interest) }))
      else if (values.stage !== initial.stage) toast.success(t('toast.stageChanged', { value: tDynamic(`stage.${values.stage}`, values.stage) }))
      else if (values.nextActionAt !== initial.nextActionAt) toast.success(t(values.nextActionAt ? 'toast.nextActionSet' : 'toast.nextActionCleared'), values.nextActionAt ? t('toast.nextActionSetDetail') : undefined)
      else toast.success(t('toast.leadStatusUpdated'))
    },
  })

  // Errors from the API that belong to one field show under that field
  const failure = save.error instanceof ApiError ? save.error.code : null
  const fieldError = (...codes: string[]) => (failure && codes.includes(failure) ? errorMessage(save.error) : undefined)
  const shownOnField = ['lost_reason_required', 'won_needs_numbers', 'invalid_application_no', 'invalid_policy_no', 'interest_locked'].includes(failure ?? '')

  const stageOptions = LEAD_WORK_STAGES.includes(lead.stage) ? LEAD_WORK_STAGES : [lead.stage, ...LEAD_WORK_STAGES]

  return (
    <DetailPanel title={t('leads.updateStatus')}>
      <div className="grid gap-x-4 px-4 pt-4 sm:grid-cols-2 sm:px-5">
        <Field label={t('leads.interest')} htmlFor="status-interest">
          <Select id="status-interest" value={values.interest} disabled={interestLocked} onChange={(event) => set({ interest: event.target.value })}>
            <option value="" disabled>
              {t('leads.choose')}
            </option>
            {choicesFor(catalogue, 'interest', lead.interest).map((option) => (
              <option key={option.id} value={option.code}>
                {option.label}
              </option>
            ))}
          </Select>
        </Field>
        <Field label={t('leads.care')} htmlFor="status-care">
          <Select id="status-care" value={values.careStatus} onChange={(event) => set({ careStatus: event.target.value })}>
            <option value="" disabled>
              {t('leads.choose')}
            </option>
            {choicesFor(catalogue, 'care_status', lead.careStatus).map((option) => (
              <option key={option.id} value={option.code}>
                {option.label}
              </option>
            ))}
          </Select>
        </Field>
        <Field label={t('leads.stage')} htmlFor="status-stage">
          <Select id="status-stage" value={values.stage} onChange={(event) => set({ stage: event.target.value as typeof lead.stage })}>
            {stageOptions.map((value) => (
              <option key={value} value={value}>
                {tDynamic(`stage.${value}`, value)}
              </option>
            ))}
          </Select>
        </Field>
        <Field label={t('leads.nextAction')} htmlFor="status-next">
          <Input id="status-next" type="datetime-local" value={values.nextActionAt} onChange={(event) => set({ nextActionAt: event.target.value })} />
        </Field>
        {values.careStatus === 'DROPPED' && (
          <div className="sm:col-span-2">
            <Field label={t('leads.lostReason')} htmlFor="status-reason" required error={fieldError('lost_reason_required')}>
              <OptionPicker kind="lost_reason" id="status-reason" label={t('leads.lostReason')} maxLength={500} invalid={!!fieldError('lost_reason_required')} placeholder={t('leads.lostReasonPlaceholder')} value={values.lostReason} onChange={(lostReason) => set({ lostReason })} />
            </Field>
          </div>
        )}
        {values.careStatus === 'WON' && (
          <>
            <Field label={t('leads.applicationNo')} htmlFor="status-application" error={fieldError('invalid_application_no', 'won_needs_numbers')}>
              <Input id="status-application" maxLength={20} aria-invalid={!!fieldError('invalid_application_no', 'won_needs_numbers')} placeholder={t('leads.applicationPlaceholder')} value={values.applicationNo} onChange={(event) => set({ applicationNo: event.target.value })} />
            </Field>
            <Field label={t('leads.policyNo')} htmlFor="status-policy" error={fieldError('invalid_policy_no')}>
              <Input id="status-policy" maxLength={9} aria-invalid={!!fieldError('invalid_policy_no')} placeholder={t('leads.policyPlaceholder')} inputMode="numeric" value={values.policyNo} onChange={(event) => set({ policyNo: event.target.value })} />
            </Field>
          </>
        )}
      </div>
      <div className="px-4 pb-4 sm:px-5 sm:pb-5">
        {interestLocked && <p className="mb-2 text-caption text-ink-meta">{t('errors.interest_locked')}</p>}
        <FormError message={save.isError && !shownOnField ? errorMessage(save.error) : undefined} />
        <Button disabled={changedKeys.length === 0 || save.isPending} onClick={() => save.mutate()}>
          {t('common.save')}
        </Button>
      </div>
    </DetailPanel>
  )
}

/** CMT-1, CMT-4, CMT-5: under "Thông tin", anyone who sees the lead comments and may @mention. */
/**
 * CMT-1 in a tab of its own. Decided 29/11/2026: the lead belongs to the agent it is given to, so a
 * comment names nobody else (no @); it reaches the people who already see the lead.
 */
function CommentsTab({ detail }: { detail: LeadDetail }) {
  const refresh = useRefresh(detail.lead.id)
  return (
    <Container className="pb-8">
      <div>
        <DetailPanel title={`${t('leads.comments')} (${detail.comments.length})`}>
          <CommentThread comments={detail.comments} userNames={detail.userNames} path={`/leads/${detail.lead.id}`} sentDetail={t('toast.commentSentDetail')} onSaved={refresh} mentions={false} feed />
        </DetailPanel>
      </div>
    </Container>
  )
}

/** NOTE-8: the author's own entry, within 24 hours; the text before is kept in the history. */
function EditNoteForm({ detail, item, onClose }: { detail: LeadDetail; item: LeadDetail['interactions'][number]; onClose: () => void }) {
  const refresh = useRefresh(detail.lead.id)
  const [body, setBody] = useState(item.note)
  const [outcome, setOutcome] = useState(item.outcome ?? '')
  const save = useMutation({
    mutationFn: () => api.patch(`/leads/${detail.lead.id}/notes/${item.id}`, { body: body.trim(), ...(item.type !== 'NOTE' && { outcome: outcome.trim() || null }) }),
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
        if (body.trim()) save.mutate()
      }}
      onCancel={onClose}
      submitLabel={t('common.save')}
      pending={save.isPending}
      submitDisabled={!body.trim()}
      error={save.isError ? errorMessage(save.error) : undefined}
    >
      <p className="mb-3 text-caption text-ink-meta">{t('leads.editNoteHelp')}</p>
      {item.type !== 'NOTE' && (
        <Field label={t('leads.outcome')} htmlFor="edit-outcome">
          <Input id="edit-outcome" maxLength={200} placeholder={t('placeholder.outcome')} value={outcome} onChange={(event) => setOutcome(event.target.value)} />
        </Field>
      )}
      <Field label={t('leads.noteText')} htmlFor="edit-note" required>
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
  const mine = (item: LeadDetail['interactions'][number]) => item.createdBy === me?.user.id && item.source === 'APP' && now - new Date(item.occurredAt).getTime() < 24 * 3_600_000
  const remove = useMutation({
    mutationFn: (item: LeadDetail['interactions'][number]) => api.delete(`/leads/${detail.lead.id}/notes/${item.id}`),
    onSuccess: async () => {
      await refresh()
      toast.info(t('toast.noteDeleted'))
      setRemoving(null)
    },
  })
  // Decided 29/11/2026: the assignee's own notebook, newest first under the box that writes one
  const notes = [...detail.interactions].reverse()
  if (!detail.seesNotes) return null
  return (
    <div className="mt-6">
    <DetailPanel title={`${t('leads.notes')} (${detail.interactions.length})`}>
      {detail.canNote ? (
        <div className="border-b border-band bg-chrome p-3">
          <NoteComposer className="mt-0" path={`/leads/${detail.lead.id}`} onSaved={refresh} />
        </div>
      ) : (
        <p className="border-b border-band bg-chrome px-4 py-2.5 text-caption text-ink-meta sm:px-5">{t('leads.notesReadOnly')}</p>
      )}
      {notes.length === 0 ? (
        <p className="px-4 py-6 text-center text-caption text-ink-meta sm:px-5">{t('leads.noNotes')}</p>
      ) : (
        <ol className="max-h-[32rem] divide-y divide-band overflow-y-auto">
          {notes.map((item) => {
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
                    {item.type !== 'NOTE' && <Badge tone="info">{tDynamic(`interaction.${item.type}`, item.type)}</Badge>}
                    {item.initial && <Badge tone="muted">{t('leads.initialNote')}</Badge>}
                    {author !== assignee && <span>{t('leads.by', { name: author })}</span>}
                    {item.editedAt && <span>· {t('leads.edited')}</span>}
                  </p>
                  {mine(item) && (
                    <RowMenu
                      label={t('common.more')}
                      items={[
                        { label: t('leads.editNote'), onSelect: () => url.set({ note: item.id }, { push: true }) },
                        ...(item.type === 'NOTE' ? [{ label: t('leads.deleteNote'), danger: true, onSelect: () => setRemoving(item) }] : []),
                      ]}
                    />
                  )}
                </div>
                {item.outcome && <p className="mt-1 text-caption font-medium text-ink">{item.outcome}</p>}
                <p className="mt-1 text-caption break-words whitespace-pre-wrap text-ink-body">{item.note}</p>
              </li>
            )
          })}
        </ol>
      )}
    </DetailPanel>
      <Dialog title={t('leads.editNoteTitle')} open={!!editing} onClose={() => url.set({ note: null })}>
        {editing && <EditNoteForm key={editing.id} detail={detail} item={editing} onClose={() => url.set({ note: null })} />}
      </Dialog>
      <ConfirmDialog message={removing ? t('leads.deleteNoteConfirm') : null} danger pending={remove.isPending} error={remove.isError ? errorMessage(remove.error) : undefined} onConfirm={() => removing && remove.mutate(removing)} onClose={() => setRemoving(null)} />
    </div>
  )
}

function InfoTab({ detail }: { detail: LeadDetail }) {
  const { lead, canWork, campaign } = detail
  const catalogue = useLeadOptions()
  return (
    <Container className="grid gap-8 pb-8 lg:grid-cols-2 [&>*]:min-w-0">
      {/* Decided 27/11/2026: a lead back in the pool says when, from whom and why */}
      {lead.releasedAt && !lead.assignedAgentCode && (
        <div className="lg:col-span-2">
          <Notice>
            {t('leads.released', {
              at: formatDateTime(lead.releasedAt),
              agent: lead.releasedFrom ? (detail.agentNames[lead.releasedFrom] ?? lead.releasedFrom) : '-',
              reason: lead.releaseReason ? tDynamic(`leads.releaseReason.${lead.releaseReason}`, lead.releaseReason) : '-',
            })}
          </Notice>
        </div>
      )}
      <div>
        <DetailPanel title={t('leads.info')}>
          <FactGroup title={t('leads.infoContact')}>
            <Fact label={t('leads.phone')} value={lead.phone} />
            <Fact label={t('leads.email')} value={lead.email} />
            <Fact label={t('leads.dob')} value={showDate(lead.dob)} />
            <Fact label={t('agents.gender')} value={lead.gender} />
            {/* Decided 26/11/2026: the place by its current names; an older typed province shows as written */}
            <Fact label={t('leads.address')} value={[lead.addressLine, lead.wardName, lead.provinceName].filter(Boolean).join(', ') || null} />
            {!lead.provinceCode && lead.province && <Fact label={t('leads.provinceOld')} value={lead.province} />}
          </FactGroup>
          <FactGroup title={t('leads.infoOrigin')}>
            <Fact label={t('leads.source')} value={<OptionLabel label={lead.source} icon={catalogue.icon('source', lead.source)} />} />
            <Fact label={t('leads.file.phoneSource')} value={lead.phoneSource} />
            <Fact label={t('leads.campaign')} value={campaign?.name} />
            <Fact label={t('leads.leadDate')} value={showDate(lead.leadDate)} />
            <Fact label={t('leads.file.progress')} value={lead.progressNote} />
          </FactGroup>
          <FactGroup title={t('leads.infoContacts')}>
            <Fact label={t('leads.firstContact')} value={lead.firstContactAt ? formatDateTime(lead.firstContactAt) : null} />
            <Fact label={t('leads.lastContact')} value={lead.lastContactAt ? formatDateTime(lead.lastContactAt) : null} />
          </FactGroup>
          <FactGroup title={t('leads.infoMore')}>
          {/* TENANT-5: the catalogue product, next to what was written freely (an import, the public form) */}
          {lead.productCode && (
            <Fact
              label={t('leads.productInterest')}
              value={
                <Link to={`/products/${encodeURIComponent(lead.productCode)}`} className="text-primary hover:underline">
                  {lead.productName ?? lead.productCode}
                </Link>
              }
            />
          )}
          {lead.productInterest && <Fact label={lead.productCode ? t('leads.productNote') : t('leads.product')} value={lead.productInterest} />}
          {lead.extraInfo && <Fact label={t('leads.extraInfo')} value={lead.extraInfo} />}
          {/* From a GA's file ("XỬ LÝ SAU", "CDYT"), shown when there is something (decided 25/11/2026) */}
          {lead.followUp10d && <Fact label={t('leads.followUp10d')} value={lead.followUp10d} />}
          {lead.followUp15d && <Fact label={t('leads.followUp15d')} value={lead.followUp15d} />}
          {lead.followUp20d && <Fact label={t('leads.followUp20d')} value={lead.followUp20d} />}
          {lead.handlingNote && <Fact label={t('leads.handlingNote')} value={lead.handlingNote} />}
          {lead.cdytStats && <Fact label={t('leads.cdytStats')} value={lead.cdytStats} />}
          {lead.cdytProfile && <Fact label={t('leads.cdytProfile')} value={lead.cdytProfile} />}
          {lead.applicationNo && <Fact label={t('leads.applicationNo')} value={lead.applicationNo} />}
          {lead.policyNo && <Fact label={t('leads.policyNo')} value={lead.policyNo} />}
          {lead.lostReason && <Fact label={t('leads.lostReason')} value={lead.lostReason} />}
          </FactGroup>
        </DetailPanel>
      </div>
      <div>
        {canWork ? (
          <StatusForm key={lead.updatedAt} detail={detail} />
        ) : (
          <Notice>{t(detail.supporting ? 'leads.supportingNotice' : 'leads.viewOnly', { name: detail.assignee?.name ?? '-' })}</Notice>
        )}
        <Timeline detail={detail} />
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

const TABS: { key: 'info' | 'tasks' | 'comments' | 'support' | 'history' | 'link'; label: MessageKey }[] = [
  { key: 'info', label: 'leads.tabInfo' },
  { key: 'tasks', label: 'leads.tabTasks' },
  // Decided 26/11/2026: who helps with the lead, without seeing its phone
  { key: 'comments', label: 'leads.tabComments' },
  { key: 'support', label: 'leads.tabSupport' },
  { key: 'history', label: 'leads.tabHistory' },
  // LEAD-32
  { key: 'link', label: 'leads.tabLink' },
]

export function LeadDetailPage() {
  const { id = '' } = useParams()
  const url = useUrlState()
  const lead = useQuery(queries.lead(id))
  const catalogue = useLeadOptions()
  const [assigning, setAssigning] = useState(false)
  const tab = url.oneOf('tab', ['tasks', 'comments', 'support', 'history', 'link']) || 'info'
  useSelectedTabInView(tab, !!lead.data)
  const editing = url.get('edit') === '1'
  const dialog = url.oneOf('dialog', ['delete', 'merge'])

  if (lead.isPending) return <Spinner />
  if (lead.isError) {
    return (
      <Container className="py-6">
        <Alert>{errorMessage(lead.error)}</Alert>
        <Link to="/leads" className="mt-4 inline-block text-link text-primary hover:underline">
          {t('leads.back')}
        </Link>
      </Container>
    )
  }
  const { data } = lead
  const { lead: info, assignee, campaign } = data

  return (
    <>
      <Container className="flex-none pt-2 pb-4">
        <Link to="/leads" className="inline-flex items-center gap-1 text-caption text-primary hover:underline">
          <ArrowLeft aria-hidden size={14} />
          {t('leads.back')}
        </Link>
        <div className="mt-2 flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <h1 className="flex flex-wrap items-center gap-2 text-page-title text-ink">
              {info.fullName}
              <Badge tone="muted" icon={Flag}>{tDynamic(`stage.${info.stage}`, info.stage)}</Badge>
              {info.careStatus && <Badge tone={careTone(info.careStatus)} icon={careIcon(info.careStatus)}>{catalogue.label('care_status', info.careStatus)}</Badge>}
              {info.interest && <Badge tone={interestTone(info.interest)} icon={interestIcon(info.interest)}>{catalogue.label('interest', info.interest)}</Badge>}
              {info.origin === 'FC_OWN' && <Badge tone="muted" icon={UserRound}>{t('leads.badgeOwn')}</Badge>}
              {info.isNew && <Badge tone="info" icon={UserPlus}>{t('leads.badgeNew')}</Badge>}
              {info.overdue && <Badge tone="danger" icon={AlarmClock}>{t('leads.badgeOverdue')}</Badge>}
            </h1>
            <p className="mt-1 text-caption text-ink-meta">
              <span className="tabular-nums">{info.phone}</span> · {assignee ? `${assignee.name ?? assignee.agentCode} (${assignee.agentCode})` : t('leads.unassigned')} · {info.source}
              {campaign && ` · ${campaign.name}`}
            </p>
          </div>
          {(data.canWork || data.canAssign) && (
            <span className="flex items-center gap-2">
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
      </Container>

      <Container className="flex-none">
        <TabBar
          label={info.fullName}
          value={tab}
          onValueChange={(key) => url.set({ tab: key === 'info' ? null : key })}
          items={TABS.map((item) => ({
            value: item.key,
            label: item.key === 'support' ? t('leads.tabSupport', { count: data.supporters.length }) : item.key === 'comments' ? t('leads.tabComments', { count: data.comments.length }) : `${t(item.label)}${item.key === 'tasks' ? ` (${data.tasks.filter((task) => task.status === 'OPEN').length})` : ''}`,
          }))}
        />
      </Container>

      {tab === 'info' && <InfoTab detail={data} />}
      {tab === 'tasks' && <TasksTab detail={data} />}
      {tab === 'comments' && <CommentsTab detail={data} />}
      {tab === 'support' && <SupportTab detail={data} />}
      {tab === 'history' && <HistoryTab detail={data} />}
      {tab === 'link' && <LeadLinkTab detail={data} />}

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
