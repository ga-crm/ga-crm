import { zodResolver } from '@hookform/resolvers/zod'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ChevronRight, FileUp, ListTree, Maximize2, Network, Plus, Trash2 } from 'lucide-react'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { useForm, useWatch, Controller } from 'react-hook-form'
import { z } from 'zod'
import { hasPermission } from '../auth/access'
import { useMe } from '../auth/useMe'
import { RANK_ORDER, directorTitle, rankRole } from '../lib/agentRoles'
import { AgentChart } from '../components/AgentChart'
import { AgentRankIssues } from '../components/AgentRankIssues'
import { CONTAINER, Alert, Badge, Button, ConfirmDialog, Container, Dialog, DialogBody, DialogFooter, EmptyState, Field, FormError, Input, PageHeader, PickList, SearchInput, Segmented, Select, Spinner, WIDE_FORM_GRID, DialogForm, LinkButton, ChoiceChips } from '../components/ui'
import { t } from '../i18n'
import { indexTree, managerCandidates, searchTree, visibleRows } from '../lib/agentTree'
import { api, errorField, errorMessage } from '../lib/api'
import { keys, queries } from '../lib/queries'
import { toast } from '../lib/toast'
import { AGENT_RANKS, AGENT_STATUSES } from '../lib/types'
import type { AgentDetail, AgentNode, AgentRemovalPreview } from '../lib/types'
import { useListSearch } from '../lib/useListSearch'
import { useUrlState } from '../lib/useUrlState'
import { agentCodeField, optionalBirthDate, optionalDate, optionalText, requiredDate, requiredText } from '../lib/validation'

const INACTIVE = AGENT_STATUSES[1]
const MAX_MANAGER_RESULTS = 50

const agentSchema = z
  .object({
    agentCode: agentCodeField,
    name: requiredText(200),
    rank: z.enum(AGENT_RANKS),
    status: z.enum(AGENT_STATUSES),
    startDate: requiredDate,
    managerCode: z.string(),
    gender: optionalText(50),
    dob: optionalBirthDate,
    phone: optionalText(30),
    endDate: optionalDate,
    officeCode: optionalText(50),
  })
  .refine((values) => !values.endDate || !values.startDate || values.endDate >= values.startDate, { path: ['endDate'], message: t('validation.endBeforeStart') })
type AgentValues = z.infer<typeof agentSchema>

const FIELD_ERRORS = {
  agent_exists: 'agentCode',
  manager_not_found: 'managerCode',
  end_before_start: 'endDate',
  // Decided 16/12/2026: the rank order of the tree
  manager_rank_too_low: 'rank',
  rank_below_reports: 'rank',
  director_rank_sum: 'rank',
} as const

/** AGT-5: search by name or code, so a GA with thousands of agents does not mean a huge dropdown. */
function ManagerPicker({ items, value, onChange, id }: { items: AgentNode[]; value: string; onChange: (code: string) => void; id: string }) {
  const [search, setSearch] = useState('')
  const shown = useMemo(() => {
    const found = searchTree(items, search)
    const matches = found ? items.filter((item) => found.has(item.agentCode)) : items
    return matches.slice(0, MAX_MANAGER_RESULTS)
  }, [items, search])
  return (
    <PickList
      id={id}
      label={t('agents.manager')}
      placeholder={t('agents.managerSearch')}
      className="h-28"
      search={search}
      onSearchChange={setSearch}
      // Decided 09/12/2026 (owner): nobody but the GA director heads the tree, so there is no "no manager" choice
      options={shown.map((option) => ({ value: option.agentCode, label: option.name, meta: option.agentCode }))}
      value={value}
      onChange={onChange}
    />
  )
}

/** Nhập tay: the same fields as a row of the template. */
function AgentForm({ agent, items, onClose, onSaved }: { agent?: AgentDetail; items: AgentNode[]; onClose: () => void; onSaved: (code: string) => void }) {
  const queryClient = useQueryClient()
  const editing = !!agent
  const schema = useMemo(
    () => agentSchema.refine((values) => editing || items.length === 0 || values.managerCode !== '', { path: ['managerCode'], message: t('errors.manager_required') }),
    [editing, items.length],
  )
  const form = useForm<AgentValues>({
    resolver: zodResolver(schema),
    mode: 'onTouched',
    defaultValues: {
      agentCode: agent?.agentCode ?? '',
      name: agent?.name ?? '',
      rank: agent?.rank ?? 'FC',
      status: agent?.status ?? AGENT_STATUSES[0],
      startDate: agent?.startDate ?? '',
      managerCode: '',
      gender: agent?.gender ?? '',
      dob: agent?.dob ?? '',
      phone: agent?.phone ?? '',
      endDate: agent?.endDate ?? '',
      officeCode: agent?.officeCode ?? '',
    },
  })
  const managerCode = useWatch({ control: form.control, name: 'managerCode' })
  const rank = useWatch({ control: form.control, name: 'rank' })
  // Decided 16/12/2026 (owner): only someone above the new agent's rank may manage them
  const candidates = useMemo(() => managerCandidates(items, undefined, rank), [items, rank])
  // Decided 09/12/2026 (owner): a new agent always has a manager, unless the tree is still empty
  const managerRequired = !editing && items.length > 0
  // A rank change can leave a manager who is no longer above the agent
  useEffect(() => {
    if (managerCode && !candidates.some((item) => item.agentCode === managerCode)) form.setValue('managerCode', '')
  }, [managerCode, candidates, form])

  const save = useMutation({
    mutationFn: ({ agentCode, managerCode: manager, gender, dob, phone, endDate, officeCode, ...required }: AgentValues) => {
      const optional = {
        gender: gender || null,
        endDate: endDate || null,
        officeCode: officeCode || null,
        // AGT-6: someone who cannot see these must not send them back as blank
        ...(agent && agent.phone === undefined ? {} : { dob: dob || null, phone: phone || null }),
      }
      return editing
        ? api.patch<AgentDetail>(`/agents/${agent.agentCode}`, { ...required, ...optional })
        : api.post<AgentDetail>('/agents', { agentCode, managerCode: manager || null, ...required, ...optional })
    },
    onSuccess: async (saved) => {
      await queryClient.invalidateQueries({ queryKey: keys.agents })
      toast.success(t(editing ? 'toast.agentUpdated' : 'toast.agentCreated', { name: saved.name }))
      onSaved(saved.agentCode)
    },
    onError: (error) => {
      const field = errorField(error, FIELD_ERRORS)
      if (field) form.setError(field, { message: errorMessage(error) })
    },
  })
  const { errors } = form.formState
  const seesPersonal = !agent || agent.phone !== undefined

  return (
    <DialogForm onSubmit={form.handleSubmit((values) => save.mutate(values))} onCancel={onClose} submitLabel={t('common.save')} pending={save.isPending} error={save.isError && !errorField(save.error, FIELD_ERRORS) ? errorMessage(save.error) : undefined}>
      <div className={WIDE_FORM_GRID}>
        <Field label={t('agents.code')} htmlFor="agent-code" required error={errors.agentCode?.message}>
          <Input id="agent-code" placeholder={t('placeholder.agentCode')} inputMode="numeric" readOnly={editing} aria-invalid={!!errors.agentCode} {...form.register('agentCode')} />
        </Field>
        <Field label={t('agents.name')} htmlFor="agent-name" required error={errors.name?.message}>
          <Input id="agent-name" placeholder={t('placeholder.name')} aria-invalid={!!errors.name} {...form.register('name')} />
        </Field>
        <Field label={t('agents.rank')} htmlFor="agent-rank" required error={errors.rank?.message}>
          <Select id="agent-rank" {...form.register('rank')}>
            {AGENT_RANKS.map((rank) => (
              <option key={rank} value={rank}>
                {rank}
              </option>
            ))}
          </Select>
        </Field>
        <Field label={t('agents.status')} required error={errors.status?.message}>
          {/* Decided 16/12/2026 (owner, form layout B): active in green, stopped in red */}
          <Controller
            control={form.control}
            name="status"
            render={({ field, fieldState }) => (
              <ChoiceChips
                ref={field.ref}
                id="agent-status"
                label={t('agents.status')}
                value={field.value}
                invalid={fieldState.invalid}
                onChange={field.onChange}
                onBlur={field.onBlur}
                options={AGENT_STATUSES.map((status) => ({ value: status, status: status === 'Đang hoạt động' ? { tone: 'ok', label: status } : { tone: 'red', label: status } }))}
              />
            )}
          />
        </Field>
        <Field label={t('agents.startDate')} htmlFor="agent-start" required error={errors.startDate?.message}>
          <Input id="agent-start" type="date" aria-invalid={!!errors.startDate} {...form.register('startDate')} />
        </Field>
        <Field label={t('agents.endDate')} htmlFor="agent-end" error={errors.endDate?.message}>
          <Input id="agent-end" type="date" aria-invalid={!!errors.endDate} {...form.register('endDate')} />
        </Field>
        <Field label={t('agents.gender')} htmlFor="agent-gender" error={errors.gender?.message}>
          <Input id="agent-gender" placeholder={t('agents.genderPlaceholder')} {...form.register('gender')} />
        </Field>
        <Field label={t('agents.officeCode')} htmlFor="agent-office" error={errors.officeCode?.message}>
          <Input id="agent-office" placeholder={t('agents.officePlaceholder')} {...form.register('officeCode')} />
        </Field>
        {seesPersonal && (
          <>
            <Field label={t('agents.dob')} htmlFor="agent-dob" error={errors.dob?.message}>
              <Input id="agent-dob" type="date" min="1900-01-01" aria-invalid={!!errors.dob} {...form.register('dob')} />
            </Field>
            <Field label={t('agents.phone')} htmlFor="agent-phone" error={errors.phone?.message}>
              <Input id="agent-phone" placeholder={t('agents.phonePlaceholder')} inputMode="tel" {...form.register('phone')} />
            </Field>
          </>
        )}
        {!editing && (
          <div className="sm:col-span-2">
            <Field label={t('agents.manager')} htmlFor="agent-manager" required={managerRequired} error={errors.managerCode?.message}>
              <ManagerPicker id="agent-manager" items={candidates} value={managerCode} onChange={(code) => form.setValue('managerCode', code, { shouldValidate: true })} />
            </Field>
          </div>
        )}
      </div>
    </DialogForm>
  )
}

/** AGT-5 */
function ManagerForm({ agent, items, onClose }: { agent: AgentDetail; items: AgentNode[]; onClose: () => void }) {
  const queryClient = useQueryClient()
  const [managerCode, setManagerCode] = useState(agent.managerCode ?? '')
  const candidates = useMemo(() => managerCandidates(items, agent.agentCode, agent.rank), [items, agent.agentCode, agent.rank])
  const save = useMutation({
    mutationFn: () => api.patch(`/agents/${agent.agentCode}/manager`, { managerCode: managerCode || null }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: keys.agents })
      toast.success(t('toast.managerChanged', { name: agent.name }), t('toast.managerChangedDetail'))
      onClose()
    },
  })
  return (
    <>
      <DialogBody>
        <p className="mb-3 text-caption text-ink-meta">{t('agents.managerHint')}</p>
        <ManagerPicker id="manager-picker" items={candidates} value={managerCode} onChange={setManagerCode} />
        <div className="mt-3">
          <FormError message={save.isError ? errorMessage(save.error) : undefined} />
        </div>
      </DialogBody>
      <DialogFooter>
        <Button variant="secondary" onClick={onClose}>
          {t('common.cancel')}
        </Button>
        <Button disabled={save.isPending || !managerCode} onClick={() => save.mutate()}>
          {t('common.save')}
        </Button>
      </DialogFooter>
    </>
  )
}

function Fact({ label, value }: { label: string; value?: string | null }) {
  return (
    <div className="grid grid-cols-[8rem_1fr] gap-2 border-b border-band py-2 text-caption">
      <dt className="text-ink-meta">{label}</dt>
      <dd className="min-w-0 break-words text-ink-body">{value || '-'}</dd>
    </div>
  )
}

/** DATA-2: stored as YYYY-MM-DD, shown as dd/mm/yyyy. */
const showDate = (value?: string | null) => (value ? value.split('-').reverse().join('/') : null)

function AgentPanel({
  code,
  canEdit,
  isDirector,
  gaName,
  teamSize,
  onEdit,
  onMove,
  onRemove,
}: {
  code: string
  canEdit: boolean
  /** Decided 09/12/2026: the GA director heads the tree, so they are neither moved nor removed. */
  isDirector: boolean
  /** The GA's name, for the director's title (decided 15/12/2026). */
  gaName: string | null
  teamSize: number
  onEdit: () => void
  onMove: () => void
  onRemove: () => void
}) {
  const agent = useQuery(queries.agent(code))
  if (agent.isPending) return <Spinner />
  if (agent.isError) return <Alert>{errorMessage(agent.error)}</Alert>
  const { data } = agent
  return (
    <>
      <h2 className="text-subhead text-ink">{data.name}</h2>
      <p className="mt-1 mb-3 text-caption text-ink-meta">
        {data.rank} · {data.agentCode}
      </p>
      <dl>
        {/* Decided 15/12/2026 (owner): what the person does at their level; the head of the tree is the GA director */}
        <Fact label={t('agents.role')} value={isDirector ? directorTitle(gaName) : rankRole(data.rank)} />
        <Fact label={t('agents.status')} value={data.status} />
        <Fact
          label={t('agents.manager')}
          value={data.managerCode ? `${data.managerName ?? t('agents.managerNotLoaded')} (${data.managerCode})` : isDirector ? t('agents.noManagerDirector', { title: directorTitle(gaName) }) : t('agents.noManager')}
        />
        <Fact label={t('agents.team')} value={String(teamSize)} />
        <Fact label={t('agents.startDate')} value={showDate(data.startDate)} />
        {/* Decided 15/12/2026 (owner): only for an agent who stopped working */}
        {data.endDate && <Fact label={t('agents.endDate')} value={showDate(data.endDate)} />}
        <Fact label={t('agents.gender')} value={data.gender} />
        <Fact label={t('agents.officeCode')} value={data.officeCode} />
        {data.phone !== undefined && (
          <>
            <Fact label={t('agents.dob')} value={showDate(data.dob)} />
            <Fact label={t('agents.phone')} value={data.phone} />
          </>
        )}
      </dl>
      {data.managerFixed && <p className="mt-2 text-caption text-ink-meta">{t('agents.managerFixed')}</p>}
      {canEdit && (
        // Decided 15/12/2026 (owner): on a desktop the actions line up in one row of equal buttons
        <div className={`mt-4 flex flex-wrap gap-2 ${isDirector ? '' : 'lg:grid lg:grid-cols-3'}`}>
          <Button variant="secondary" className="lg:px-2!" onClick={onEdit}>
            {t('agents.edit')}
          </Button>
          {!isDirector && (
            <>
              <Button variant="secondary" className="lg:px-2!" onClick={onMove}>
                {t('agents.changeManager')}
              </Button>
              <Button variant="danger" className="lg:px-2!" onClick={onRemove}>
                <Trash2 aria-hidden size={16} />
                {t('agents.remove')}
              </Button>
            </>
          )}
        </div>
      )}
    </>
  )
}

/** Decided 09/12/2026: says what removing an agent moves where, before it is confirmed. */
function removalMessage(name: string, code: string, preview: AgentRemovalPreview | undefined, refused: boolean): string {
  if (refused) return t('agents.removeConfirm', { name, code })
  if (!preview) return t('agents.removeChecking', { name, code })
  const count = (kind: keyof AgentRemovalPreview['counts']) => preview.counts[kind] ?? 0
  const person = (who: { agentCode: string; name: string | null }) => `${who.name ?? who.agentCode} (${who.agentCode})`
  return [
    t('agents.removeConfirm', { name, code }),
    t('agents.removeMoves', { leads: count('leads'), clients: count('clients'), policies: count('policies'), tasks: count('tasks'), director: person(preview.director) }),
    preview.reports > 0 && (preview.manager ? t('agents.removeTeam', { count: preview.reports, manager: person(preview.manager) }) : t('agents.removeTeamTop', { count: preview.reports })),
    count('requests') > 0 && t('agents.removeRequests', { count: count('requests') }),
    t('agents.removeKeeps'),
  ]
    .filter(Boolean)
    .join(' ')
}

/** AGT-8 */
export function AgentsPage() {
  const { data: me } = useMe()
  const url = useUrlState()
  const search = useListSearch(url)
  const tree = useQuery(queries.agentTree())
  const items = useMemo(() => tree.data?.items ?? [], [tree.data])
  const directorCode = tree.data?.directorCode ?? null
  const index = useMemo(() => indexTree(items), [items])
  const shown = useMemo(() => searchTree(items, search.committed), [items, search.committed])

  const selected = url.get('agent')
  const creating = url.get('create') === '1'
  const canEdit = hasPermission(me, 'agents.edit_tree')
  // Decided 11/12/2026 (owner): only the GA director and Admin import the agent tree
  const canUpload = hasPermission(me, 'imports.agent_tree')

  // Top levels start open. What the user changes is stored as the difference from that.
  const [toggled, setToggled] = useState<ReadonlySet<string>>(new Set())
  const [allOpen, setAllOpen] = useState<boolean | null>(null)
  // A selected agent from the URL stays visible after a reload
  const selectedPath = useMemo(() => new Set(index.byCode.get(selected)?.ancestors ?? []), [index, selected])
  // Stable, so the org chart lays its boxes out again only when a branch opens or closes
  const isExpanded = useCallback(
    (code: string) => {
      const open = allOpen ?? (index.byCode.get(code)?.depth ?? 0) < 1
      return (toggled.has(code) ? !open : open) || selectedPath.has(code)
    },
    [allOpen, index, toggled, selectedPath],
  )
  const toggle = useCallback(
    (code: string) =>
      setToggled((current) => {
        const next = new Set(current)
        if (next.has(code)) next.delete(code)
        else next.add(code)
        return next
      }),
    [],
  )
  const expandAll = (open: boolean) => {
    setAllOpen(open)
    setToggled(new Set())
  }

  const rows = visibleRows(index, isExpanded, shown)
  // AGT-8 (decided 09/12/2026): the same tree as an org chart, where a box is dragged to move it
  const chart = url.get('view') === 'chart'
  const queryClient = useQueryClient()
  const [moving, setMoving] = useState<{ code: string; managerCode: string } | null>(null)
  const move = useMutation({
    mutationFn: ({ code, managerCode }: { code: string; managerCode: string }) => api.patch(`/agents/${code}/manager`, { managerCode }),
    onSuccess: async (_, { code }) => {
      await queryClient.invalidateQueries({ queryKey: keys.agents })
      toast.success(t('toast.managerChanged', { name: index.byCode.get(code)?.name ?? code }), t('toast.managerChangedDetail'))
      setMoving(null)
    },
  })
  // Decided 09/12/2026 (owner): removing an agent moves their customers to the GA director
  const [removing, setRemoving] = useState<string | null>(null)
  const removal = useQuery({ ...queries.agentRemoval(removing ?? ''), enabled: !!removing })
  const remove = useMutation({
    mutationFn: (code: string) => api.delete(`/agents/${encodeURIComponent(code)}`),
    onSuccess: async (_, code) => {
      const director = removal.data?.director
      setRemoving(null)
      url.set({ agent: null })
      // Leads, clients, tasks and accounts changed hands too
      await queryClient.invalidateQueries()
      toast.success(
        t('toast.agentRemoved', { name: index.byCode.get(code)?.name ?? code }),
        director ? t('toast.agentRemovedDetail', { director: director.name ?? director.agentCode }) : undefined,
      )
    },
  })
  const removingAgent = removing ? index.byCode.get(removing) : undefined
  const movingAgent = moving ? index.byCode.get(moving.code) : undefined
  const movingTo = moving ? index.byCode.get(moving.managerCode) : undefined
  // Decided 09/12/2026 (owner): the chart enlarged in a dialog that fills the window
  const enlarged = url.get('zoom') === '1'
  const chartProps = {
    index,
    isExpanded,
    toggle,
    shown,
    selected,
    canMove: canEdit,
    director: directorCode,
    onMove: (code: string, managerCode: string) => {
      move.reset()
      setMoving({ code, managerCode })
    },
  }
  const selectedAgent = useQuery({ ...queries.agent(selected), enabled: !!selected && (url.get('edit') === '1' || url.get('move') === '1') })
  const closeDialogs = () => url.set({ edit: null, move: null, create: null })
  // The selected agent's details, beside the tree on the page and beside the enlarged chart
  const details = selected ? (
    <AgentPanel
      key={selected}
      code={selected}
      canEdit={canEdit}
      isDirector={selected === directorCode}
      gaName={me?.tenant?.name ?? null}
      teamSize={index.teamSize.get(selected) ?? 0}
      onEdit={() => url.set({ edit: 1 }, { push: true })}
      onMove={() => url.set({ move: 1 }, { push: true })}
      onRemove={() => {
        remove.reset()
        setRemoving(selected)
      }}
    />
  ) : (
    <p className="text-caption text-ink-meta">{t('agents.selectHint')}</p>
  )

  return (
    <>
      <PageHeader
        title={t('agents.title')}
        subtitle={tree.data ? t('agents.count', { count: items.length }) : undefined}
        action={
          <span className="flex flex-wrap gap-2">
            {canUpload && (
              <LinkButton to="/agents/import" variant="secondary">
                <FileUp aria-hidden size={16} />
                {t('agents.import')}
              </LinkButton>
            )}
            {canEdit && (
              <Button onClick={() => url.set({ create: 1 }, { push: true })}>
                <Plus aria-hidden size={16} />
                {t('agents.add')}
              </Button>
            )}
          </span>
        }
      />

      <div className={`${CONTAINER} flex-none pb-3`}>
        <div className="flex flex-wrap items-center gap-3 rounded-lg border border-band bg-canvas px-3 py-2.5 md:px-4">
          <SearchInput className="min-w-48 flex-1 sm:max-w-md" label={t('common.search')} placeholder={t('agents.searchPlaceholder')} value={search.input} onValueChange={search.onChange} />
          <Segmented
            label={t('agents.view')}
            value={chart ? 'chart' : 'tree'}
            onValueChange={(key) => url.set({ view: key === 'chart' ? 'chart' : null })}
            options={[
              {
                value: 'tree',
                label: (
                  <span className="flex items-center gap-1.5">
                    <ListTree aria-hidden size={16} />
                    {t('agents.viewTree')}
                  </span>
                ),
              },
              {
                value: 'chart',
                label: (
                  <span className="flex items-center gap-1.5">
                    <Network aria-hidden size={16} />
                    {t('agents.viewChart')}
                  </span>
                ),
              },
            ]}
          />
          <span className="flex flex-wrap gap-1">
            <Button variant="ghost" onClick={() => expandAll(true)}>
              {t('agents.expandAll')}
            </Button>
            <Button variant="ghost" onClick={() => expandAll(false)}>
              {t('agents.collapseAll')}
            </Button>
            {items.length > 0 && (
              <Button variant="secondary" onClick={() => url.set({ zoom: 1 }, { push: true })}>
                <Maximize2 aria-hidden size={16} />
                {t('agents.enlarge')}
              </Button>
            )}
          </span>
        </div>
        {/* Decided 17/12/2026 (owner): old links out of rank order, for the director or Admin to move */}
        {canEdit && (
          <div className="mt-2">
            <AgentRankIssues items={items} onMove={(code) => url.set({ agent: code, move: 1 }, { push: true })} />
          </div>
        )}
      </div>

      <Container className="flex min-h-0 flex-1 flex-col gap-4 pb-4 lg:flex-row md:pb-6">
        <div className={`min-w-0 flex-1 rounded-lg border border-band bg-canvas lg:h-full ${chart && rows.length > 0 ? 'h-[65dvh] flex-none overflow-hidden lg:flex-1' : 'overflow-auto p-3'}`}>
          {tree.isPending && <Spinner />}
          {tree.isError && <Alert>{errorMessage(tree.error)}</Alert>}
          {tree.data && items.length === 0 && <EmptyState>{canEdit || canUpload ? t('agents.empty') : t('agents.emptyReadOnly')}</EmptyState>}
          {tree.data && items.length > 0 && rows.length === 0 && <EmptyState>{t('agents.noMatch')}</EmptyState>}
          {rows.length > 0 && chart && (
            <AgentChart {...chartProps} onSelect={(code) => url.set({ agent: code })} />
          )}
          {rows.length > 0 && !chart && (
            <ul role="tree" aria-label={t('agents.title')}>
              {rows.map(({ agent, level }) => {
                const hasTeam = index.children.has(agent.agentCode)
                const expanded = shown ? true : isExpanded(agent.agentCode)
                const isSelected = selected === agent.agentCode
                return (
                  <li key={agent.agentCode} role="treeitem" aria-level={level + 1} aria-expanded={hasTeam ? expanded : undefined} aria-selected={isSelected} className={`flex items-center rounded-md ${isSelected ? 'bg-band-blue' : 'hover:bg-chrome'}`} style={{ paddingLeft: `${level * 20}px` }}>
                    <button
                      type="button"
                      aria-label={expanded ? t('agents.collapseBranch', { name: agent.name }) : t('agents.expandBranch', { name: agent.name })}
                      disabled={!hasTeam || !!shown}
                      onClick={() => toggle(agent.agentCode)}
                      className={`flex size-9 flex-none cursor-pointer items-center justify-center rounded-md text-ink-meta hover:text-ink disabled:cursor-default ${hasTeam ? '' : 'invisible'}`}
                    >
                      <ChevronRight aria-hidden size={16} className={`transition-transform duration-150 motion-reduce:transition-none ${expanded ? 'rotate-90' : ''}`} />
                    </button>
                    <button type="button" onClick={() => url.set({ agent: agent.agentCode })} className="flex min-h-9 min-w-0 flex-1 cursor-pointer items-center gap-2 py-1 pr-2 text-left text-caption">
                      <Badge tone="muted" title={agent.agentCode === directorCode ? directorTitle(me?.tenant?.name) : rankRole(agent.rank)}>
                        {agent.rank}
                      </Badge>
                      <span className={`min-w-0 truncate ${isSelected ? 'font-medium text-primary-deep' : 'text-ink'}`}>{agent.name}</span>
                      {/* Decided 15/12/2026 (owner): the head of the tree says they are the GA director */}
                      {agent.agentCode === directorCode && <Badge tone="info">{t('agents.director')}</Badge>}
                      <span className="flex-none text-ink-meta tabular-nums">{agent.agentCode}</span>
                      {agent.status === INACTIVE && <Badge tone="warning">{t('agents.inactive')}</Badge>}
                      {hasTeam && <span className="ml-auto flex-none text-ink-meta tabular-nums">{t('agents.teamSize', { count: index.teamSize.get(agent.agentCode) ?? 0 })}</span>}
                    </button>
                  </li>
                )
              })}
            </ul>
          )}
          {/* Decided 15/12/2026 (owner): what each level does, under the tree */}
          {rows.length > 0 && !chart && (
            <dl className="mt-3 flex flex-wrap gap-x-4 gap-y-1 border-t border-band px-2 pt-3 text-caption text-ink-meta">
              <div className="flex gap-1">
                <dt className="font-medium text-ink">{t('agents.director')}:</dt>
                <dd>{t('agents.directorRole')}</dd>
              </div>
              {RANK_ORDER.map((rank) => (
                <div key={rank} className="flex gap-1">
                  <dt className="font-medium text-ink">{rank}:</dt>
                  <dd>{rankRole(rank)}</dd>
                </div>
              ))}
            </dl>
          )}
        </div>

        <aside className="flex-none overflow-auto rounded-lg border border-band bg-canvas p-5 lg:h-full lg:w-[28rem]">
          {details}
        </aside>
      </Container>

      <Dialog size="full" title={t('agents.chart')} description={canEdit ? t('agents.chartDragHint') : t('agents.enlargeHint')} open={enlarged} onClose={() => url.set({ zoom: null })}>
        {/* Decided 09/12/2026 (owner): the chart with one bar of controls and, beside it, the details of the agent clicked */}
        <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
          <div className="min-h-0 min-w-0 flex-1">
            {enlarged && rows.length > 0 && (
              <AgentChart
                {...chartProps}
                minimap
                onSelect={(code) => url.set({ agent: code })}
                toolbar={
                  <>
                    <SearchInput className="min-w-56 flex-1 sm:max-w-sm" label={t('common.search')} placeholder={t('agents.searchPlaceholder')} value={search.input} onValueChange={search.onChange} />
                    <span className="flex gap-1">
                      <Button variant="ghost" onClick={() => expandAll(true)}>
                        {t('agents.expandAll')}
                      </Button>
                      <Button variant="ghost" onClick={() => expandAll(false)}>
                        {t('agents.collapseAll')}
                      </Button>
                    </span>
                  </>
                }
              />
            )}
            {enlarged && tree.data && rows.length === 0 && (
              <div className="p-4">
                <EmptyState>{t('agents.noMatch')}</EmptyState>
              </div>
            )}
          </div>
          {/* A phone shows the details only once an agent is picked, leaving the chart the room */}
          <aside className={`max-h-[35%] flex-none overflow-auto border-t border-band p-5 lg:max-h-none lg:w-[28rem] lg:border-t-0 lg:border-l ${selected ? '' : 'max-lg:hidden'}`}>{details}</aside>
        </div>
      </Dialog>
      <Dialog size="xl" title={t('agents.addTitle')} open={creating && canEdit} onClose={closeDialogs}>
        {creating && canEdit && <AgentForm items={items} onClose={closeDialogs} onSaved={(code) => url.set({ create: null, agent: code })} />}
      </Dialog>
      <Dialog size="xl" title={t('agents.editTitle')} open={url.get('edit') === '1' && canEdit && !!selectedAgent.data} onClose={closeDialogs}>
        {url.get('edit') === '1' && canEdit && selectedAgent.data && <AgentForm key={selected} agent={selectedAgent.data} items={items} onClose={closeDialogs} onSaved={closeDialogs} />}
      </Dialog>
      <ConfirmDialog
        message={
          movingAgent && movingTo
            ? t((index.teamSize.get(movingAgent.agentCode) ?? 0) > 0 ? 'agents.moveConfirm' : 'agents.moveConfirmAlone', {
                name: movingAgent.name,
                manager: `${movingTo.name} (${movingTo.agentCode})`,
                count: index.teamSize.get(movingAgent.agentCode) ?? 0,
              })
            : null
        }
        pending={move.isPending}
        error={move.isError ? errorMessage(move.error) : undefined}
        onConfirm={() => moving && move.mutate(moving)}
        onClose={() => setMoving(null)}
      />
      <ConfirmDialog
        danger
        message={removing ? removalMessage(removingAgent?.name ?? removing, removing, removal.data, removal.isError) : null}
        pending={!removal.data || remove.isPending}
        error={removal.isError ? errorMessage(removal.error) : remove.isError ? errorMessage(remove.error) : undefined}
        onConfirm={() => removing && removal.data && remove.mutate(removing)}
        onClose={() => setRemoving(null)}
      />
      <Dialog title={t('agents.changeManager')} open={url.get('move') === '1' && canEdit && !!selectedAgent.data} onClose={closeDialogs}>
        {url.get('move') === '1' && canEdit && selectedAgent.data && <ManagerForm key={selected} agent={selectedAgent.data} items={items} onClose={closeDialogs} />}
      </Dialog>
    </>
  )
}
