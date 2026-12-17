import { zodResolver } from '@hookform/resolvers/zod'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { AlarmClock, CircleOff, CircleX, RotateCcw, Sparkles, Columns3, ContactRound, ListChecks, UserX, Eye, Pencil, Download, FileUp, Table2, Handshake, Mail, MessageSquareText, Phone, Plus, Trash2, UserPen, UserPlus, UserRound } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Controller, useForm } from 'react-hook-form'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { z } from 'zod'
import { hasPermission, overseesLine, runsGa } from '../auth/access'
import { canAssignLeads } from '../lib/nav'
import { useContactDeadlineHours, useMe } from '../auth/useMe'
import { useIsMobile } from '../hooks/use-mobile'
import { LeadBoard } from '../components/LeadBoard'
import { LeadAssignDialog } from '../components/LeadAssignDialog'
import { LeadStatusDialog } from '../components/LeadStatusDialog'
import { LeadConvertDialog } from '../components/LeadConvertDialog'
import { LeadPeek } from '../components/LeadPeek'
import { LeadEditDialog } from '../components/LeadEditForm'
import { LeadDeleteDialog } from '../components/LeadRemoval'
import { OptionPicker } from '../components/OptionPicker'
import { PlaceFields } from '../components/PlaceFields'
import { ProvincePicker, WardPicker } from '../components/PlacePicker'
import { ProductPicker } from '../components/ProductPicker'
import { DataTable } from '../components/DataTable'
import { Alert, Badge, Button, Card, Container, Dialog, EmptyState, IconButton, Field, FilterBand, FilterField, FilterTags, Input, MoreFilters, NotSet, PageHeader, Pagination, PhoneLine, RowMenu, SearchInput, Segmented, Select, Spinner, TabBar, Textarea, TruncatedText, FormSection, DialogForm, LinkButton } from '../components/ui'
import { formatDate, formatDateTime, t, tDynamic } from '../i18n'
import type { MessageKey } from '../i18n'
import { api, errorField, errorMessage } from '../lib/api'
import { careStatus, interestStatus, showDate } from '../lib/leadLabels'
import { DueDate } from '../components/DueDate'
import { statusCell } from '../lib/statusCell'
import type { CellStatus } from '../lib/statusCell'
import { fitColumn } from '../lib/columnWidth'
import { keys, queries } from '../lib/queries'
import { dateRangeProblem, readDateRange } from '../lib/dateRange'
import { readNotice } from '../lib/noticeFilter'
import { NoticeListFilter } from '../components/NoticeListFilter'
import { vietnamToday } from '../lib/reportPeriods'
import { toast } from '../lib/toast'
import { useLeadOptions } from '../lib/leadOptions'
import { DepartedWorkNotice } from '../components/DepartedWorkNotice'
import { UploaderHandbackNotice } from '../components/UploaderHandbackNotice'
import { LEAD_POOLS, LEAD_STAGES } from '../lib/types'
import type { LeadCounts, LeadPool, LeadRow } from '../lib/types'
import { useListSearch } from '../lib/useListSearch'
import { usePrefetchNextPage } from '../lib/usePrefetchNextPage'
import { useLeaveEmptyPage, useUrlState } from '../lib/useUrlState'
import { optionalBirthDate, optionalEmail, optionalText, phoneField, requiredText } from '../lib/validation'
import { OptionLabel } from '../components/OptionIcon'

type TabKey = 'mine' | 'supporting' | 'isNew' | 'newComment' | 'overdue' | 'all'

/** LEAD-36 */
const TABS: { key: TabKey; label: Parameters<typeof t>[0]; count?: Exclude<keyof LeadCounts, 'pool'>; managerOnly?: boolean; lineToo?: boolean; query: Record<string, string> }[] = [
  // Decided 15/12/2026 (owner): a line manager sees every lead of their line here
  { key: 'all', label: 'leads.tabAll', count: 'all', managerOnly: true, lineToo: true, query: {} },
  { key: 'mine', label: 'leads.tabMine', count: 'mine', query: { mine: '1' } },
  // Decided 29/11/2026: the leads someone supports are not theirs, but they need to find them
  { key: 'supporting', label: 'leads.tabSupporting', count: 'supporting', query: { supporting: '1' } },
  { key: 'isNew', label: 'leads.tabNew', count: 'isNew', query: { isNew: '1' } },
  { key: 'newComment', label: 'leads.tabComment', count: 'newComment', query: { newComment: '1' } },
  { key: 'overdue', label: 'leads.tabOverdue', count: 'overdue', query: { overdue: '1' } },
  // Decided 17/12/2026 (owner): the unassigned leads and the pool moved to "Lead chưa phân công" (/leads/pool)
  // Decided 15/12/2026 (owner): the per-agent sheet moved to its own screen, "Báo cáo lead" (/leads/report)
]

/** LEAD-21: one assignment takes at most this many leads. */
const MAX_ASSIGN = 200

const schema = z.object({
  fullName: requiredText(200),
  phone: phoneField,
  // OPT-3: a typed value may become a catalogue label
  source: requiredText(60),
  // LEAD-3, changed 26/11/2026: may stay blank and be answered later
  email: optionalEmail,
  // Decided 26/11/2026: the province after 1/7/2025 and the street address; decided 04/12/2026,
  // the commune is not asked when creating a lead (it can be set on the edit form)
  provinceCode: z.string(),
  addressLine: optionalText(300),
  gender: optionalText(50),
  dob: optionalBirthDate,
  note: optionalText(4000),
  campaignId: z.string(),
  assignedAgentCode: z.string(),
  // TENANT-5: a shown product of the shared catalogue, optional
  productCode: z.string(),
})
type FormValues = z.infer<typeof schema>

const FIELD_ERRORS = { invalid_phone: 'phone', phone_exists: 'phone', agent_not_found: 'assignedAgentCode', campaign_not_found: 'campaignId', unknown_option: 'source', unknown_product: 'productCode', unknown_place: 'provinceCode' } as const

/** LEAD-3 */
function CreateLeadForm({ manages, onClose, onCreated }: { manages: boolean; onClose: () => void; onCreated: (id: string) => void }) {
  const queryClient = useQueryClient()
  const facets = useQuery(queries.leadFacets())
  const assignees = useQuery({ ...queries.leadAssignees(), enabled: manages })
  const form = useForm<FormValues>({
    resolver: zodResolver(schema),
    // Errors appear when leaving a field, then update while it is being corrected
    mode: 'onTouched',
    defaultValues: { fullName: '', phone: '', source: '', email: '', provinceCode: '', addressLine: '', gender: '', dob: '', note: '', campaignId: '', assignedAgentCode: '', productCode: '' },
  })
  const create = useMutation({
    mutationFn: ({ email, provinceCode, addressLine, gender, dob, note, campaignId, assignedAgentCode, productCode, ...required }: FormValues) =>
      api.post<{ id: string }>('/leads', {
        ...required,
        email: email || undefined,
        provinceCode: provinceCode || undefined,
        addressLine: addressLine || undefined,
        gender: gender || undefined,
        dob: dob || undefined,
        note: note || undefined,
        campaignId: campaignId || undefined,
        assignedAgentCode: assignedAgentCode || undefined,
        productCode: productCode || undefined,
      }),
    onSuccess: async ({ id }, { fullName }) => {
      // OPT-13: a typed source has joined the GA's list, so the pickers and filters need it
      await Promise.all([queryClient.invalidateQueries({ queryKey: keys.leads }), queryClient.invalidateQueries({ queryKey: keys.leadOptions })])
      toast.success(t('toast.leadCreated', { name: fullName }))
      onCreated(id)
    },
    onError: (error) => {
      const field = errorField(error, FIELD_ERRORS)
      if (field) form.setError(field, { message: errorMessage(error) })
    },
  })
  const { errors } = form.formState

  return (
    <DialogForm onSubmit={form.handleSubmit((values) => create.mutate(values))} onCancel={onClose} submitLabel={t('common.save')} pending={create.isPending} error={create.isError && !errorField(create.error, FIELD_ERRORS) ? errorMessage(create.error) : undefined}>
      {!manages && <p className="mb-3 text-caption text-ink-meta">{t('leads.ownHint')}</p>}
      {/* Decided 16/12/2026 (owner, form layout B): the fields in titled groups */}
      <FormSection title={t('form.section.contact')} icon={ContactRound}>
        <Field label={t('leads.fullName')} htmlFor="lead-name" required error={errors.fullName?.message}>
          <Input id="lead-name" icon={<UserRound aria-hidden />} placeholder={t('placeholder.name')} aria-invalid={!!errors.fullName} {...form.register('fullName')} />
        </Field>
        <Field label={t('leads.phone')} htmlFor="lead-phone" required error={errors.phone?.message}>
          <Input id="lead-phone" icon={<Phone aria-hidden />} placeholder={t('agents.phonePlaceholder')} inputMode="tel" aria-invalid={!!errors.phone} {...form.register('phone')} />
        </Field>
        <Field label={t('leads.email')} htmlFor="lead-email" error={errors.email?.message}>
          <Input id="lead-email" icon={<Mail aria-hidden />} type="email" placeholder={t('placeholder.email')} aria-invalid={!!errors.email} {...form.register('email')} />
        </Field>
        <Field label={t('leads.dob')} htmlFor="lead-dob" error={errors.dob?.message}>
          <Input id="lead-dob" type="date" min="1900-01-01" aria-invalid={!!errors.dob} {...form.register('dob')} />
        </Field>
        <Field label={t('agents.gender')} htmlFor="lead-gender" error={errors.gender?.message}>
          <Input id="lead-gender" placeholder={t('agents.genderPlaceholder')} {...form.register('gender')} />
        </Field>
        <PlaceFields control={form.control} setValue={form.setValue} errors={errors} idPrefix="lead" ward={false} />
      </FormSection>
      <FormSection title={t('form.section.interest')} icon={Handshake}>
        <Field label={t('leads.source')} htmlFor="lead-source" required error={errors.source?.message}>
          {/* OPT-13 (24/11/2026): pick one of the GA's shown sources or type a new one, which joins the list */}
          <Controller
            control={form.control}
            name="source"
            render={({ field, fieldState }) => (
              <OptionPicker ref={field.ref} kind="source" pickOnly id="lead-source" label={t('leads.source')} maxLength={60} placeholder={t('leads.sourcePlaceholder')} value={field.value} onChange={field.onChange} onBlur={field.onBlur} invalid={fieldState.invalid} />
            )}
          />
        </Field>
        <Field label={t('leads.productInterest')} htmlFor="lead-product" error={errors.productCode?.message}>
          <Controller
            control={form.control}
            name="productCode"
            render={({ field, fieldState }) => (
              <ProductPicker ref={field.ref} id="lead-product" label={t('leads.productInterest')} emptyLabel={t('leads.noProduct')} value={field.value} onChange={field.onChange} onBlur={field.onBlur} invalid={fieldState.invalid} />
            )}
          />
        </Field>
        {manages && (
          <Field label={t('leads.campaign')} htmlFor="lead-campaign" error={errors.campaignId?.message}>
            <Select id="lead-campaign" {...form.register('campaignId')}>
              <option value="">{t('leads.noCampaign')}</option>
              {facets.data?.campaigns.map((campaign) => (
                <option key={campaign.id} value={campaign.id}>
                  {campaign.name}
                </option>
              ))}
            </Select>
          </Field>
        )}
      </FormSection>
      {manages && (
        <FormSection title={t('form.section.assignment')} icon={UserPen}>
          <Field label={t('leads.assignee')} htmlFor="lead-assignee" error={errors.assignedAgentCode?.message}>
            <Select id="lead-assignee" {...form.register('assignedAgentCode')}>
              <option value="">{t('leads.unassigned')}</option>
              {assignees.data?.items.map((agent) => (
                <option key={agent.agentCode} value={agent.agentCode}>
                  {agent.name} ({agent.agentCode})
                </option>
              ))}
            </Select>
          </Field>
        </FormSection>
      )}
      <Field label={t('leads.initialNote')} htmlFor="lead-note" error={errors.note?.message}>
        <Textarea id="lead-note" rows={2} placeholder={t('leads.notePlaceholder')} {...form.register('note')} />
      </Field>
    </DialogForm>
  )
}

/** The customer's name, which opens the lead. */
function CustomerCell({ lead }: { lead: LeadRow }) {
  return (
    <TruncatedText text={lead.fullName}>
      <Link to={`/leads/${lead.id}`} className="font-medium text-primary hover:underline">
        {lead.fullName}
      </Link>
    </TruncatedText>
  )
}

/** A free text cell on one line; decided 04/12/2026: a cut text shows whole in a tooltip. */
function TextCell({ value }: { value: string | null }) {
  return value ? <TruncatedText text={value} /> : <NotSet tag />
}

/** Decided 17/12/2026 (owner): the latest note or contact, its day first, its text cut to the cell. */
function LatestNoteCell({ note }: { note: LeadRow['latestNote'] }) {
  if (!note) return <NotSet tag />
  const text = [note.type === 'NOTE' ? null : tDynamic(`interaction.${note.type}`, note.type), note.outcome, note.note].filter(Boolean).join(' · ')
  return (
    <span className="flex min-w-0 items-baseline gap-2">
      <span className="flex-none text-ink-meta tabular-nums">{formatDate(note.occurredAt)}</span>
      <span className="min-w-0 flex-1">
        <TruncatedText text={text} />
      </span>
    </span>
  )
}

/** What needs attention on a lead, in its own column. */
function SignalsCell({ lead }: { lead: LeadRow }) {
  if (!(lead.isNew || lead.newComment || lead.origin === 'FC_OWN' || lead.overdue || lead.supporting)) return <NotSet tag>{t('common.noSignals')}</NotSet>
  return (
    <span className="flex flex-wrap gap-1">
      {/* Decided 26/11/2026: seen only as a supporter, so the phone is masked */}
      {lead.supporting && <Badge tone="notable" icon={Handshake}>{t('leads.badgeSupporting')}</Badge>}
      {lead.overdue && <Badge tone="danger" icon={AlarmClock}>{t('leads.badgeOverdue')}</Badge>}
      {lead.isNew && <Badge tone="info" icon={UserPlus}>{t('leads.badgeNew')}</Badge>}
      {lead.newComment && <Badge tone="notable" icon={MessageSquareText}>{t('leads.badgeComment')}</Badge>}
      {lead.origin === 'FC_OWN' && <Badge tone="muted" icon={UserRound}>{t('leads.badgeOwn')}</Badge>}
    </span>
  )
}

/**
 * Decided 17/12/2026 (owner): "Lead chưa phân công", the lead list in its pool form: the leads nobody
 * works, by why (`LEAD_POOLS`): all of them, the leads of people who have left included, then new,
 * dropped ("Chốt xịt"), left without care, not interested, the customer who filled the form again,
 * and those still held by people who have left. For who gives leads out.
 */
export function LeadPoolPage() {
  return <LeadsPage pool />
}

/**
 * Decided 17/12/2026 (owner): why a lead of the pool has nobody working it: still held by someone who
 * has left, a customer who filled the form again, why their agent let them go, or new.
 */
function poolStatus(lead: LeadRow, group: string): CellStatus {
  if (lead.assignedAgentCode) {
    const label = t('leads.poolHeldBy', { name: lead.agentName ?? lead.assignedAgentCode })
    return { tone: 'gray', label, title: label, icon: UserX }
  }
  const reason = (key: LeadPool, tone: CellStatus['tone'], icon: LucideIcon): CellStatus => {
    const label = t(`leads.pool.${key}`)
    const from = lead.releasedAt ? t('leads.poolFrom', { name: lead.releasedFromName ?? lead.releasedFrom ?? '-', date: formatDate(lead.releasedAt) }) : ''
    return {
      tone,
      icon,
      // The longer line, which also sizes the column
      title: from.length > label.length ? from : label,
      label: (
        <>
          <span className="block truncate">{label}</span>
          {from && <span className="block truncate text-caption opacity-80">{from}</span>}
        </>
      ),
    }
  }
  if (group === 'REREGISTERED') return reason('REREGISTERED', 'violet', RotateCcw)
  if (lead.releaseReason === 'DROPPED') return reason('DROPPED', 'red', CircleX)
  if (lead.releaseReason === 'IDLE') return reason('IDLE', 'amber', AlarmClock)
  if (lead.releaseReason === 'NOT_INTERESTED') return reason('NOT_INTERESTED', 'gray', CircleOff)
  return reason('NEW', 'blue', Sparkles)
}

/** Section 16.3. Decided 17/12/2026 (owner): "Lead hoạt động" lists only the leads someone holds. */
export function LeadsPage({ pool = false }: { pool?: boolean }) {
  const { data: me } = useMe()
  const navigate = useNavigate()
  const url = useUrlState()
  const search = useListSearch(url)
  const manages = hasPermission(me, 'leads.manage')
  const assigns = !!me && canAssignLeads(me)
  const canImport = hasPermission(me, 'leads.import')
  const line = overseesLine(me)
  const counts = useQuery(queries.leadCounts())
  const deadlineHours = useContactDeadlineHours()
  const tabs: { key: string; label: string; count?: number; query: Record<string, string> }[] = pool
    ? LEAD_POOLS.map((group) => ({
        key: group,
        label: t(`leads.pool.${group}`),
        count: counts.data?.pool?.[group],
        query: { pool: group },
      }))
    : TABS.filter((tab) => manages || !tab.managerOnly || (line && tab.lineToo)).map((tab) => ({
        key: tab.key,
        label: t(tab.label, { hours: deadlineHours }),
        count: tab.count ? counts.data?.[tab.count] : undefined,
        query: { ...tab.query, held: '1' },
      }))
  // Links from before 17/12/2026 to the list's "Chưa phân công" and "Khách bị bỏ" tabs, or to the
  // leads of nobody, open "Lead chưa phân công" with the rest of their filters
  const { search: rawSearch } = useLocation()
  useEffect(() => {
    const old = new URLSearchParams(rawSearch)
    const tabName = old.get('tab')
    if (pool || (tabName !== 'unassigned' && tabName !== 'released' && old.get('assignee') !== 'NONE')) return
    old.delete('assignee')
    if (tabName === 'unassigned' || tabName === 'released') old.delete('tab')
    const rest = old.toString()
    navigate(`/leads/pool${rest ? `?${rest}` : ''}`, { replace: true })
  }, [pool, rawSearch, navigate])
  const tabKey = url.oneOf(
    'tab',
    tabs.map((tab) => tab.key),
  )
  const tab = tabs.find((item) => item.key === tabKey) ?? tabs[0]

  const catalogue = useLeadOptions()
  // OPT-1: the codes are the GA's own, so the API simply finds nothing for an unknown one
  const interest = url.get('interest')
  const care = url.get('care')
  const stage = url.oneOf('stage', LEAD_STAGES)
  const source = url.get('source')
  // Decided 03/12/2026: the lead file's "NGUỒN SĐT"
  const phoneSource = url.get('phoneSource')
  const campaignId = url.get('campaign')
  const assignee = url.get('assignee')
  // TENANT-5: leads interested in one catalogue product
  const product = url.get('product')
  // Decided 26/11/2026: leads in a province, and in one of its communes
  const province = url.get('province')
  const ward = province ? url.get('ward') : ''
  // Decided 15/12/2026 (CLAUDE.md rule 11): lead dates up to today, the end not before the start; a
  // hand-edited value the API would refuse is dropped, a wrong pick is not applied and says why
  const today = vietnamToday()
  const { from, to } = readDateRange({ from: url.get('from'), to: url.get('to') }, today)
  const setDates = (next: { from: string; to: string }, changed: 'from' | 'to') => {
    const problem = dateRangeProblem(next, today, changed)
    if (problem) toast.warning(t(`filter.date.${problem}` as MessageKey))
    else url.set({ from: next.from || null, to: next.to || null, page: null })
  }
  const order = url.oneOf('order', ['asc', 'desc']) as 'asc' | 'desc' | ''
  // Section 16: table or kanban; the pool is a table
  const board = !pool && url.oneOf('view', ['board']) === 'board'
  // Decided 16/12/2026 (owner): opened from a notice, the list shows the leads it is about
  const notice = readNotice(url.get('notice'))

  const params = {
    page: url.page,
    pageSize: url.pageSize,
    q: search.committed,
    interest,
    care,
    stage,
    source,
    phoneSource,
    campaignId,
    product,
    province,
    ward,
    from,
    to,
    order,
    // The pool has no agent filter; "Lead hoạt động" has no "nobody"
    assignee: pool || assignee === 'NONE' ? '' : assignee,
    notice: notice || undefined,
    ...tab.query,
  }
  const leads = useQuery({ ...queries.leads(params), enabled: !board })
  usePrefetchNextPage(queries.leads, params, leads.data)
  useLeaveEmptyPage(url, leads.data?.items.length)
  const facets = useQuery(queries.leadFacets())

  const queryClient = useQueryClient()
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set())
  const [assigning, setAssigning] = useState(false)
  const creating = url.get('create') === '1'
  const items = leads.data?.items ?? []
  // A lead one only supports is not theirs to assign, so it cannot be selected
  const selectable = items.filter((item) => !item.supporting)
  const allOnPage = selectable.length > 0 && selectable.every((item) => selected.has(item.id))
  const toggleOne = (id: string) =>
    setSelected((current) => {
      const next = new Set(current)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  const togglePage = () =>
    setSelected((current) => {
      const next = new Set(current)
      for (const item of selectable) {
        if (allOnPage) next.delete(item.id)
        else next.add(item.id)
      }
      return next
    })

  // LEAD-24: "Chọn tất cả theo bộ lọc", the ids in list order, capped at one assignment
  const { page: _page, pageSize: _pageSize, ...filterParams } = params
  const total = leads.data?.total ?? 0
  const wide = !useIsMobile()
  // Decided 03/12/2026: the leads of the current filter as the customer's lead file (exports.data)
  const canExport = hasPermission(me, 'exports.data')
  const exportFile = useMutation({
    mutationFn: () => api.download('/leads/export.xlsx', { ...params, page: undefined, pageSize: undefined }),
    onSuccess: () => toast.success(t('toast.leadsExported', { count: total }), t('toast.leadsExportedDetail')),
    onError: (error) => toast.error(t('toast.leadsExportFailed'), errorMessage(error)),
  })
  const selectByFilter = useMutation({
    mutationFn: () => queryClient.fetchQuery(queries.leadIds(filterParams)),
    onSuccess: ({ ids }) => setSelected(new Set(ids)),
    onError: (error) => toast.error(t('leads.selectByFilterFailed'), errorMessage(error)),
  })
  const canSelectMore = allOnPage && total > items.length && selected.size < Math.min(total, MAX_ASSIGN)

  const filtered = !!(search.input || interest || care || stage || source || campaignId || product || province || assignee || from || to)
  // Decided 29/11/2026: what sits behind "Bộ lọc"; the search and the care status stay in view
  const assigneeFilter = !pool && tab.key !== 'mine'
  const moreFilters = [interest, stage, source, campaignId, product, province, ward, assigneeFilter ? assignee : '', from, to].filter(Boolean).length
  const clearMoreFilters = () => url.set({ interest: null, stage: null, source: null, campaign: null, product: null, province: null, ward: null, assignee: null, from: null, to: null, page: null })
  const clearFilters = () => {
    search.onChange('')
    url.set({ q: null, interest: null, care: null, stage: null, source: null, campaign: null, product: null, province: null, ward: null, assignee: null, from: null, to: null, page: null })
  }
  // Decided 30/11/2026: every filter in use, by name and value, removable one by one
  const products = useQuery({ ...queries.products(), enabled: !!product })
  const provinces = useQuery({ ...queries.provinces(), enabled: !!province })
  const wards = useQuery({ ...queries.wards(province), enabled: !!ward })
  const drop = (patch: Record<string, null>) => () => url.set({ ...patch, page: null })
  // Decided 15/12/2026 (owner): the agent column fits every agent's name on one line, the GA's agents rather than the page's so it keeps its width
  const agentColumnWidth = fitColumn([t('leads.unassigned'), ...(facets.data?.agents ?? []).map((agent) => agent.name)], { min: 120 })
  // Decided 17/12/2026 (owner): who let a lead go shows whole, as an agent's name does (CLAUDE.md rule 10)
  const poolColumnWidth = fitColumn(
    [t('leads.pool.NOT_INTERESTED'), ...items.map((lead) => poolStatus(lead, tab.key).title)],
    { min: 180, extra: 24 },
  )
  const agentName = (code: string) => (code === 'NONE' ? t('leads.unassigned') : code === 'DEPARTED' ? t('departed.filter') : (facets.data?.agents.find((agent) => agent.code === code)?.name ?? code))
  const tags = [
    search.committed && { key: 'q', label: t('leads.searchTag'), value: search.committed, onRemove: () => search.onChange('') },
    care && { key: 'care', label: t('leads.care'), value: care === 'NONE' ? t('leads.noCare') : catalogue.label('care_status', care), onRemove: drop({ care: null }) },
    interest && { key: 'interest', label: t('leads.interest'), value: interest === 'NONE' ? t('leads.noInterest') : catalogue.label('interest', interest), onRemove: drop({ interest: null }) },
    stage && { key: 'stage', label: t('leads.stage'), value: tDynamic(`stage.${stage}`, stage), onRemove: drop({ stage: null }) },
    source && { key: 'source', label: t('leads.source'), value: catalogue.label('source', source), onRemove: drop({ source: null }) },
    phoneSource && { key: 'phoneSource', label: t('leads.phoneSource'), value: phoneSource, onRemove: drop({ phoneSource: null }) },
    campaignId && { key: 'campaign', label: t('leads.campaign'), value: facets.data?.campaigns.find((campaign) => campaign.id === campaignId)?.name ?? '…', onRemove: drop({ campaign: null }) },
    product && { key: 'product', label: t('leads.productInterest'), value: products.data?.items.find((item) => item.productCode === product)?.productName ?? product, onRemove: drop({ product: null }) },
    province && { key: 'province', label: t('leads.province'), value: provinces.data?.items.find((place) => place.code === province)?.name ?? '…', onRemove: drop({ province: null, ward: null }) },
    ward && { key: 'ward', label: t('leads.ward'), value: wards.data?.items.find((place) => place.code === ward)?.name ?? '…', onRemove: drop({ ward: null }) },
    assignee && assigneeFilter && { key: 'assignee', label: t('leads.assignee'), value: agentName(assignee), onRemove: drop({ assignee: null }) },
    from && { key: 'from', label: t('leads.from'), value: showDate(from) ?? from, onRemove: drop({ from: null }) },
    to && { key: 'to', label: t('leads.to'), value: showDate(to) ?? to, onRemove: drop({ to: null }) },
  ].filter((item) => !!item)

  return (
    <>
      <PageHeader
        title={t(pool ? 'leads.poolTitle' : 'leads.title')}
        action={
          <span className="flex flex-wrap gap-2">
            {manages && !pool && (
              <LinkButton to="/leads/deleted" variant="dashed">
                <Trash2 aria-hidden size={16} />
                {t('leads.deletedLink')}
              </LinkButton>
            )}
            {canExport && !board && (
              <Button variant="secondary" disabled={exportFile.isPending || total === 0} onClick={() => exportFile.mutate()}>
                <Download aria-hidden size={16} />
                {t('leads.export')}
              </Button>
            )}
            {canImport && (
              <LinkButton to="/leads/import" variant="secondary">
                <FileUp aria-hidden size={16} />
                {t('leads.import')}
              </LinkButton>
            )}
            <Button onClick={() => url.set({ create: 1 }, { push: true })}>
              <Plus aria-hidden size={16} />
              {t('leads.add')}
            </Button>
          </span>
        }
      />

      <Container className="flex-none">
        <TabBar
          label={t(pool ? 'leads.poolTitle' : 'leads.title')}
          value={tab.key}
          onValueChange={(key) => {
            setSelected(new Set())
            url.set({ tab: key, page: null })
          }}
          items={tabs.map((item) => ({
            value: item.key,
            label: (
              <>
                {item.label}
                {item.count !== undefined && <span className="tabular-nums"> ({item.count})</span>}
              </>
            ),
          }))}
        />
      </Container>
      {/* The notice may render nothing; the frame then hides, so it adds no gap */}
      {manages && assignee !== 'DEPARTED' && tab.key !== 'DEPARTED' && (
        <Container className="flex-none space-y-2 pb-3 empty:hidden">
          <DepartedWorkNotice variant="leads" onShowLeads={() => navigate('/leads/pool?tab=DEPARTED')} />
          {/* Decided 10/12/2026: the leads agents imported before their uploads went to them */}
          {pool && (tab.key === 'ALL' || tab.key === 'NEW') && runsGa(me) && <UploaderHandbackNotice />}
        </Container>
      )}

      {notice && (
        <Container className="flex-none pb-3">
          <NoticeListFilter kind="leads" count={leads.data?.total} onClear={() => url.set({ notice: null, page: null })} />
        </Container>
      )}
      <FilterBand className="flex flex-col gap-2.5">
        <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
        <FilterField label={t('common.search')} className="sm:max-w-sm sm:min-w-56 sm:flex-1">
          <SearchInput label={t('common.search')} placeholder={t(manages ? 'leads.searchManager' : 'leads.searchAgent')} value={search.input} onValueChange={search.onChange} />
        </FilterField>
        <FilterField label={t('leads.care')} className="sm:w-48 sm:flex-none">
          <Select value={care} onChange={(event) => url.set({ care: event.target.value, page: null })}>
            <option value="">{t('leads.allCare')}</option>
            <option value="NONE">{t('leads.noCare')}</option>
            {catalogue.all('care_status').map((option) => (
              <option key={option.id} value={option.code}>
                {option.label}
              </option>
            ))}
          </Select>
        </FilterField>
        <MoreFilters count={moreFilters} onClear={clearMoreFilters}>
          <FilterField label={t('leads.interest')} showLabel>
            <Select value={interest} onChange={(event) => url.set({ interest: event.target.value, page: null })}>
              <option value="">{t('leads.allInterests')}</option>
              <option value="NONE">{t('leads.noInterest')}</option>
              {catalogue.all('interest').map((option) => (
                <option key={option.id} value={option.code}>
                  {option.label}
                </option>
              ))}
            </Select>
          </FilterField>
          <FilterField label={t('leads.stage')} showLabel>
            <Select value={stage} onChange={(event) => url.set({ stage: event.target.value, page: null })}>
              <option value="">{t('leads.allStages')}</option>
              {LEAD_STAGES.map((value) => (
                <option key={value} value={value}>
                  {tDynamic(`stage.${value}`, value)}
                </option>
              ))}
            </Select>
          </FilterField>
          <FilterField label={t('leads.source')} showLabel>
            <Select value={source} onChange={(event) => url.set({ source: event.target.value, page: null })}>
              <option value="">{t('leads.allSources')}</option>
              {catalogue.all('source').map((option) => (
                <option key={option.id} value={option.code}>
                  {option.label}
                </option>
              ))}
            </Select>
          </FilterField>
          <FilterField label={t('leads.phoneSource')} showLabel>
            <Select value={phoneSource} onChange={(event) => url.set({ phoneSource: event.target.value, page: null })}>
              <option value="">{t('leads.allPhoneSources')}</option>
              {facets.data?.phoneSources.map((value) => (
                <option key={value} value={value}>
                  {value}
                </option>
              ))}
            </Select>
          </FilterField>
          <FilterField label={t('leads.campaign')} showLabel>
            <Select value={campaignId} onChange={(event) => url.set({ campaign: event.target.value, page: null })}>
              <option value="">{t('leads.allCampaigns')}</option>
              {facets.data?.campaigns.map((campaign) => (
                <option key={campaign.id} value={campaign.id}>
                  {campaign.name}
                </option>
              ))}
            </Select>
          </FilterField>
          <FilterField label={t('leads.productInterest')} showLabel>
            <ProductPicker label={t('leads.productInterest')} placeholder={t('leads.allProducts')} emptyLabel={t('leads.allProducts')} value={product} onChange={(code) => url.set({ product: code, page: null })} />
          </FilterField>
          <FilterField label={t('leads.province')} showLabel>
            <ProvincePicker label={t('leads.province')} placeholder={t('leads.allProvinces')} emptyLabel={t('leads.allProvinces')} value={province} onChange={(code) => url.set({ province: code, ward: null, page: null })} />
          </FilterField>
          <FilterField label={t('leads.ward')} showLabel>
            <WardPicker label={t('leads.ward')} provinceCode={province} placeholder={t('leads.allWards')} emptyLabel={t('leads.allWards')} value={ward} onChange={(code) => url.set({ ward: code, page: null })} />
          </FilterField>
          {assigneeFilter && (
            <FilterField label={t('leads.assignee')} showLabel>
              <Select value={assignee} onChange={(event) => url.set({ assignee: event.target.value, page: null })}>
                <option value="">{t('leads.allAssignees')}</option>
                {manages && <option value="DEPARTED">{t('departed.filter')}</option>}
                {facets.data?.agents.map((agent) => (
                  <option key={agent.code} value={agent.code}>
                    {agent.name}
                  </option>
                ))}
              </Select>
            </FilterField>
          )}
          <FilterField label={t('leads.from')} showLabel>
            <Input type="date" title={t('leads.from')} value={from} min="1900-01-01" max={to || today} onChange={(event) => setDates({ from: event.target.value, to }, 'from')} />
          </FilterField>
          <FilterField label={t('leads.to')} showLabel>
            <Input type="date" title={t('leads.to')} value={to} min={from || '1900-01-01'} max={today} onChange={(event) => setDates({ from, to: event.target.value }, 'to')} />
          </FilterField>
        </MoreFilters>
        {!pool && (
        <span className="flex items-center gap-1 sm:ml-auto">
          <Segmented
            label={t('leads.view')}
            value={board ? 'board' : 'table'}
            onValueChange={(key) => url.set({ view: key === 'board' ? 'board' : null, page: null, col: null })}
            options={[
              {
                value: 'table',
                label: (
                  <span className="flex items-center gap-1.5">
                    <Table2 aria-hidden size={16} />
                    {t('leads.viewTable')}
                  </span>
                ),
              },
              {
                value: 'board',
                label: (
                  <span className="flex items-center gap-1.5">
                    <Columns3 aria-hidden size={16} />
                    {t('leads.viewBoard')}
                  </span>
                ),
              },
            ]}
          />
        </span>
        )}
        </div>
        <FilterTags items={tags} onClearAll={clearFilters} />
      </FilterBand>

      {board ? (
        <Card>
          <LeadBoard params={filterParams} manages={manages} />
        </Card>
      ) : (
      <Card>
        {leads.isPending && <Spinner />}
        {leads.isError && <Alert className="m-4">{errorMessage(leads.error)}</Alert>}
        {leads.data && items.length === 0 && <EmptyState>{filtered ? t('leads.noMatch') : t('leads.empty')}</EmptyState>}
        {leads.data && items.length > 0 && (
          <>
            <DataTable<LeadRow>
              rows={items}
              rowKey="id"
              loading={leads.isPlaceholderData}
              minWidth={2450}
              // Decided 16/12/2026 (owner, table layout B): a lead past its contact deadline (LEAD-36) is tinted red
              rowTone={(lead) => (lead.overdue ? 'alert' : null)}
              sort={{ key: 'leadDate', order: order || null, onChange: (next) => url.set({ order: next, page: null }) }}
              rowSelection={
                assigns
                  ? {
                      columnWidth: 44,
                      preserveSelectedRowKeys: true,
                      selectedRowKeys: [...selected],
                      // A lead one only supports is not theirs to assign
                      getCheckboxProps: (lead) => ({ disabled: lead.supporting, 'aria-label': t('leads.selectOne', { name: lead.fullName }) }),
                      onSelect: (lead) => toggleOne(lead.id),
                      onSelectAll: () => togglePage(),
                    }
                  : undefined
              }
              // Decided 17/12/2026 (owner, replacing 03/12 and 04/12): what an agent works from comes first, so a
              // 1280 px screen shows who to call, where the customer stands and when they were promised a call:
              // name (fixed on a wide screen), phone, interest, care result, next contact, then what needs a look,
              // the latest note and the description; who holds the lead and the lead file's other columns follow.
              // In "Lead chưa phân công" why nobody works the lead stays right after the name. The download
              // keeps the lead file's own order
              columns={[
                { key: 'customer', title: t('leads.file.customer'), width: 190, fixed: wide ? 'left' : undefined, render: (_value, lead) => <CustomerCell lead={lead} /> },
                // Decided 17/12/2026 (owner): in "Lead chưa phân công" why nobody works the lead leads the row
                ...(pool ? [{ key: 'pool', title: t('leads.poolReason'), width: poolColumnWidth, ...statusCell<LeadRow>((lead) => poolStatus(lead, tab.key)) }] : []),
                { key: 'phone', title: t('leads.file.phone'), width: 160, render: (_value, lead) => <PhoneLine phone={lead.phone} name={lead.fullName} label={false} /> },
                {
                  key: 'interest',
                  title: t('leads.file.interest'),
                  width: 196,
                  ...statusCell<LeadRow>((lead) => (lead.interest ? interestStatus(lead.interest, catalogue.label('interest', lead.interest)) : null)),
                },
                {
                  key: 'care',
                  title: t('leads.file.care'),
                  width: 196,
                  ...statusCell<LeadRow>((lead) => (lead.careStatus ? careStatus(lead.careStatus, catalogue.label('care_status', lead.careStatus)) : null)),
                },
                // Decided 15/12/2026 (owner): a due time is red when past and blue when today
                { key: 'nextAction', title: t('leads.nextAction'), width: 160, className: 'whitespace-nowrap text-ink-meta', render: (_value, lead) => (lead.nextActionAt ? <DueDate at={lead.nextActionAt} /> : <NotSet tag />) },
                { key: 'signals', title: t('leads.signals'), width: 160, render: (_value, lead) => <SignalsCell lead={lead} /> },
                // Decided 17/12/2026 (owner): "Tiến độ" is the latest entry of the lead's notes, as on its page, and
                // the customer's description (which took in "Tư vấn") follows it
                { key: 'latestNote', title: t('leads.latestNote'), width: 280, render: (_value, lead) => <LatestNoteCell note={lead.latestNote} /> },
                { key: 'description', title: t('leads.description'), width: 260, render: (_value, lead) => <TextCell value={lead.description} /> },
                { key: 'lastContact', title: t('leads.lastContact'), width: 160, className: 'whitespace-nowrap text-ink-meta', render: (_value, lead) => (lead.lastContactAt ? formatDateTime(lead.lastContactAt) : <NotSet tag />) },
                // Decided 16/12/2026 (owner, table layout B): a lead nobody holds fills its cell in amber
                ...(pool
                  ? []
                  : [
                      {
                        key: 'agent',
                        title: t('leads.file.agent'),
                        width: agentColumnWidth,
                        className: 'whitespace-nowrap',
                        ...statusCell<LeadRow>(
                          (lead) => (lead.assignedAgentCode ? null : { tone: 'amber', label: t('leads.unassigned'), icon: UserX }),
                          (lead) => lead.agentName ?? lead.assignedAgentCode,
                        ),
                      },
                    ]),
                {
                  key: 'source',
                  title: t('leads.file.source'),
                  width: 130,
                  render: (_value, lead) => (
                    <span title={lead.source}>
                      <OptionLabel label={lead.source} icon={catalogue.icon('source', lead.source)} />
                    </span>
                  ),
                },
                { key: 'campaign', title: t('leads.file.campaign'), width: 160, render: (_value, lead) => <TextCell value={lead.campaignName} /> },
                { key: 'phoneSource', title: t('leads.file.phoneSource'), width: 160, render: (_value, lead) => <TextCell value={lead.phoneSource} /> },
                { key: 'region', title: t('leads.file.region'), width: 160, render: (_value, lead) => <TextCell value={lead.province} /> },
                // Decided 15/12/2026 (owner): each column fits its content (a date, a number, the "not set" tag); a longer title takes two lines
                { key: 'leadDate', title: t('leads.leadDate'), width: 128, className: 'whitespace-nowrap text-ink-meta', render: (_value, lead) => showDate(lead.leadDate) },
                { key: 'updated', title: t('leads.file.updated'), width: 112, className: 'whitespace-nowrap text-ink-meta', render: (_value, lead) => formatDate(lead.updatedAt) },
                // Decided 10/12/2026 (owner): update the interest and care status without opening the lead
                {
                  key: 'actions',
                  title: t('common.actions'),
                  width: 104,
                  align: 'center',
                  fixed: wide ? 'right' : undefined,
                  render: (_value, lead) => (
                    <span className="inline-flex gap-1">
                      {/* Decided 10/12/2026 (owner): the lead's details without leaving the list */}
                      <IconButton label={t('leads.peekTitle')} onClick={() => url.set({ peek: lead.id }, { push: true })}>
                        <Eye className="size-4" aria-hidden />
                      </IconButton>
                      {/* Decided 16/12/2026 (owner): one edit button opening the lead's actions, each over the
                          list: the detail page's info form and status box, assigning and deleting */}
                      <RowMenu
                        label={t('leads.rowActions')}
                        icon={UserPen}
                        items={[
                          { label: t('leads.editLead'), icon: Pencil, onSelect: () => url.set({ editLead: lead.id }, { push: true }) },
                          { label: t('leads.updateStatus'), icon: ListChecks, onSelect: () => url.set({ status: lead.id }, { push: true }) },
                          ...(assigns ? [{ label: t('leads.assign'), icon: UserPlus, onSelect: () => url.set({ assignLead: lead.id }, { push: true }) }] : []),
                          // LEAD-40: only who manages leads deletes them (the API checks it again)
                          ...(manages ? [{ label: t('leads.delete'), icon: Trash2, danger: true, onSelect: () => url.set({ deleteLead: lead.id }, { push: true }) }] : []),
                        ]}
                      />
                    </span>
                  ),
                },
              ]}
            />
            <Pagination page={leads.data.page} pageSize={leads.data.pageSize} total={leads.data.total} onPage={url.setPage} onPageSize={url.setPageSize} />
          </>
        )}
      </Card>
      )}

      {/* LEAD-24: fixed at the foot of the screen, so it stays in reach after picking the last rows */}
      {assigns && selected.size > 0 && (
        <div className="sticky bottom-0 z-10 flex-none border-t border-band bg-band-blue">
          <Container className="flex flex-wrap items-center gap-3 py-2">
            <span className="text-caption text-ink-body">{t('leads.selected', { count: selected.size })}</span>
            <Button disabled={selected.size > MAX_ASSIGN} onClick={() => setAssigning(true)}>
              {t('leads.assign')}
            </Button>
            {canSelectMore && (
              <Button variant="ghost" disabled={selectByFilter.isPending} onClick={() => selectByFilter.mutate()}>
                {total > MAX_ASSIGN ? t('leads.selectByFilterCapped', { count: MAX_ASSIGN }) : t('leads.selectByFilter', { count: total })}
              </Button>
            )}
            <Button variant="ghost" onClick={() => setSelected(new Set())}>
              {t('leads.clearSelection')}
            </Button>
            {selected.size > MAX_ASSIGN && <span className="text-caption text-alert">{t('leads.tooMany')}</span>}
          </Container>
        </div>
      )}

      <Dialog size="xl" title={t('leads.addTitle')} open={creating} onClose={() => url.set({ create: null })}>
        {creating && <CreateLeadForm manages={manages} onClose={() => url.set({ create: null })} onCreated={(id) => navigate(`/leads/${id}`)} />}
      </Dialog>
      <LeadStatusDialog leadId={url.get('status') || null} onClose={() => url.set({ status: null })} onWon={(id) => url.set({ status: null, convert: id })} />
      <LeadConvertDialog leadId={url.get('convert') || null} onClose={() => url.set({ convert: null })} />
      <LeadEditDialog leadId={url.get('editLead') || null} onClose={() => url.set({ editLead: null })} />
      {manages && <LeadDeleteDialog leadId={url.get('deleteLead') || null} onClose={() => url.set({ deleteLead: null })} />}
      {/* One lead from its row menu; the bar below assigns the picked ones */}
      {assigns && (
        <LeadAssignDialog
          leadIds={url.get('assignLead') ? [url.get('assignLead')] : []}
          allowUnassign={manages}
          open={!!url.get('assignLead')}
          onClose={() => url.set({ assignLead: null })}
          onDone={() => url.set({ assignLead: null })}
        />
      )}
      {/* The board opens its own */}
      {!board && <LeadPeek id={url.get('peek') || null} onClose={() => url.set({ peek: null })} />}
      <LeadAssignDialog
        leadIds={[...selected]}
        allowUnassign={manages}
        open={assigning}
        onClose={() => setAssigning(false)}
        onDone={() => {
          setAssigning(false)
          setSelected(new Set())
        }}
      />
    </>
  )
}
