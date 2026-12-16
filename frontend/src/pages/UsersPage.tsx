import { CircleCheck } from 'lucide-react'
import { zodResolver } from '@hookform/resolvers/zod'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type { QueryClient } from '@tanstack/react-query'
import { useEffect, useMemo, useState } from 'react'
import { Controller, useForm } from 'react-hook-form'
import { z } from 'zod'
import { hasPermission, hasRole } from '../auth/access'
import { useMe } from '../auth/useMe'
import { Alert, Badge, Button, Card, Container, ChipGroup, ClearFilters, ConfirmDialog, CopyLink, Dialog, EmptyState, Field, FilterBand, FilterField, Input, PageHeader, Pagination, PresenceDot, RowMenu, SearchInput, Select, Spinner, DialogForm } from '../components/ui'
import { DataTable } from '../components/DataTable'
import type { RowMenuItem } from '../components/ui'
import { formatDateTime, t, tDynamic } from '../i18n'
import { api, ApiError, errorField, errorMessage } from '../lib/api'
import { DepartedWorkNotice } from '../components/DepartedWorkNotice'
import { presenceText, usePresenceInfo, useNow } from '../lib/presence'
import { keys, queries } from '../lib/queries'
import { useListSearch } from '../lib/useListSearch'
import { usePrefetchNextPage } from '../lib/usePrefetchNextPage'
import { AGENT_ROLES, TENANT_ROLES } from '../lib/types'
import type { AgentRank } from '../lib/types'
import { toast } from '../lib/toast'
import type { CodeChangeCounts, CodeChangeImpact, User, UserStatus } from '../lib/types'
import { useLeaveEmptyPage, useUrlState } from '../lib/useUrlState'
import { outranks, pickerLabel, pickerRows } from '../lib/agentTree'
import { badgeStatus, statusCell } from '../lib/statusCell'

// Spec section 20 codes that belong to one field of the user forms
const USER_FIELD_ERRORS = { email_taken: 'email', agent_code_taken: 'agentCode', agent_code_required: 'agentCode', manager_not_found: 'managerCode', manager_rank_too_low: 'managerCode' } as const

// USER-7: archived users only show when this filter asks for them
const STATUSES: UserStatus[] = ['ACTIVE', 'INVITED', 'DISABLED', 'ARCHIVED']

const baseSchema = z.object({
  name: z.string().trim().min(1, t('validation.required')).max(100),
  roles: z.array(z.string()).min(1, t('validation.roles')),
  agentCode: z
    .string()
    .trim()
    .regex(/^\d{0,20}$/, t('validation.agentCode')),
  // Decided 26/11/2026: where a new agent code joins the tree
  managerCode: z.string(),
  // Decided 27/11/2026: set by the manager field when the account joins the tree under someone
  managerNeeded: z.boolean().optional(),
})

// ROLE-2
const needsAgentCode = (values: { roles: string[]; agentCode: string }) =>
  !values.roles.some((role) => AGENT_ROLES.includes(role)) || values.agentCode.length > 0
const agentCodeRule = { path: ['agentCode'], message: t('errors.agent_code_required') }

// USER-6: the email can be changed on edit too
const inviteSchema = baseSchema
  .extend({ email: z.string().trim().pipe(z.email(t('validation.email'))) })
  .refine(needsAgentCode, agentCodeRule)
  .refine((values) => !values.managerNeeded || values.managerCode.length > 0, { path: ['managerCode'], message: t('errors.manager_required') })

type InviteValues = z.infer<typeof inviteSchema>

const statusBadge = (status: UserStatus) => (
  <Badge tone={status === 'ACTIVE' ? 'info' : status === 'DISABLED' ? 'danger' : 'muted'}>
    {tDynamic(`status.${status}`, status)}
  </Badge>
)

/**
 * Decided 27/11/2026: the GA has one director, created by the Platform Admin, so nobody here is
 * offered the role; an account that already holds it keeps the chip so a save does not drop it.
 * The API refuses it too (director_by_platform).
 */
function useRoleOptions(held: readonly string[] = []) {
  return TENANT_ROLES.filter((role) => role !== 'GAD' || held.includes('GAD')).map((role) => ({
    value: role,
    label: tDynamic(`role.${role}`, role),
  }))
}

/**
 * The tree rank an account added by hand takes, from its highest agent role (as the API does).
 * Decided 29/11/2026: an Admin with an agent code sits right under the GA director. Decided
 * 17/12/2026 (owner): the roles rank GAD > Admin (AD) > BM > UM > FC, and the Admin has their own
 * level on the tree, AD.
 */
const RANK_OF_ROLE: [string, AgentRank][] = [
  ['GAD', 'SUM'],
  ['ADMIN', 'AD'],
  ['BM', 'BM'],
  ['UM', 'UM'],
  ['FC', 'FC'],
]
/** Admin without an agent role: the API places them under the director, so nothing is picked. */
const adminOnly = (roles: readonly string[]) => roles.includes('ADMIN') && !RANK_OF_ROLE.some(([role]) => role !== 'ADMIN' && roles.includes(role))

/**
 * Decided 26/11/2026: an account with an agent role whose code is not on the tree joins it on save,
 * under the manager picked here. The field always shows, so the dialog keeps its height; it is
 * off when the code is already on the tree (moving an agent belongs to the tree screen), when the
 * account has no agent role, or when the person may not edit the tree. Only agents of a higher rank
 * than the account's are offered (SUM > BM > UM > SA > FC), as the API requires.
 */
function ManagerField({ form, savedCode }: { form: ReturnType<typeof useForm<InviteValues>>; savedCode?: string | null }) {
  const { data: me } = useMe()
  const canEditTree = hasPermission(me, 'agents.edit_tree')
  const tree = useQuery({ ...queries.agentTree(), enabled: canEditTree })
  const roles = form.watch('roles') ?? []
  const code = (form.watch('agentCode') ?? '').trim()
  const rank = RANK_OF_ROLE.find(([role]) => roles.includes(role))?.[1]
  const agents = useMemo(() => tree.data?.items ?? [], [tree.data])
  const onTree = code ? agents.find((agent) => agent.agentCode === code) : undefined
  // Decided 13/12/2026: a changed code that is not on the tree yet is given to the agent with the
  // saved code, who keeps their place and team, so nothing joins the tree
  const recoded = canEditTree && !onTree && /^\d+$/.test(code) && !!savedCode && code !== savedCode ? agents.find((agent) => agent.agentCode === savedCode) : undefined
  const placed = onTree ?? recoded
  const joins = canEditTree && !!rank && /^\d+$/.test(code) && !placed
  const underDirector = adminOnly(roles)
  // In tree order, so each choice still shows where it sits; then only those above the new rank
  const choices = useMemo(
    () => (underDirector ? [] : pickerRows(agents).filter((row) => row.agent.agentCode !== code && (placed || (!!rank && outranks(row.agent.rank, rank))))),
    [underDirector, agents, code, placed, rank],
  )
  const picked = form.watch('managerCode')
  // A role change can leave a manager who is no longer above the account
  useEffect(() => {
    if (picked && !placed && !choices.some((row) => row.agent.agentCode === picked)) form.setValue('managerCode', '')
  }, [picked, placed, choices, form])
  // Decided 27/11/2026: the person adding the account is its manager unless someone else is picked,
  // when they are on the tree above the new rank. A choice by hand stays.
  const [chosenByHand, setChosenByHand] = useState(false)
  const mine = me?.user.agentCode ?? null
  useEffect(() => {
    if (joins && !chosenByHand && !picked && mine && choices.some((row) => row.agent.agentCode === mine)) form.setValue('managerCode', mine)
  }, [joins, chosenByHand, picked, mine, choices, form])
  // Decided 27/11/2026: every agent hangs under someone above them; only when nobody is above yet
  // may the account start a branch
  const needed = joins && !underDirector && choices.length > 0
  useEffect(() => {
    if (form.getValues('managerNeeded') !== needed) form.setValue('managerNeeded', needed)
  }, [needed, form])
  const registered = form.register('managerCode')
  const hint = !canEditTree
    ? t('users.managerNoRight')
    : onTree
      ? t('users.managerOnTree', { name: onTree.name })
      : recoded
        ? t('users.managerRecode', { from: recoded.agentCode })
        : joins && underDirector
          ? t('users.managerAdmin')
          : joins
            ? t('users.managerJoins', { rank: rank! })
            : t('users.managerHint')
  const { errors } = form.formState
  return (
    <Field label={t('users.manager')} htmlFor="user-manager" error={errors.managerCode?.message} hint={hint}>
      <Select
        id="user-manager"
        disabled={!joins || underDirector}
        aria-invalid={!!errors.managerCode}
        {...registered}
        onChange={(event) => {
          setChosenByHand(true)
          void registered.onChange(event)
        }}
        value={placed ? (placed.managerCode ?? '') : picked}
      >
        <option value="" disabled={needed}>
          {underDirector && joins ? t('users.managerDirector') : needed || !joins ? t('users.managerPick') : t('users.managerNone')}
        </option>
        {choices.map((row) => (
          <option key={row.agent.agentCode} value={row.agent.agentCode}>
            {pickerLabel(row)}
          </option>
        ))}
      </Select>
    </Field>
  )
}

function UserFormFields({ form, emailHint, savedCode }: { form: ReturnType<typeof useForm<InviteValues>>; emailHint?: string; savedCode?: string | null }) {
  const roleOptions = useRoleOptions(form.getValues('roles') ?? [])
  const { errors } = form.formState
  const roles = form.watch('roles') ?? []
  return (
    <>
      <Field label={t('users.email')} htmlFor="user-email" required error={errors.email?.message} hint={emailHint}>
        <Input id="user-email" placeholder={t('placeholder.email')} type="email" aria-invalid={!!errors.email} {...form.register('email')} />
      </Field>
      <Field label={t('users.name')} htmlFor="user-name" required error={errors.name?.message}>
        <Input id="user-name" placeholder={t('placeholder.name')} aria-invalid={!!errors.name} {...form.register('name')} />
      </Field>
      <Field label={t('users.roles')} required error={errors.roles?.message}>
        <Controller
          control={form.control}
          name="roles"
          render={({ field }) => <ChipGroup label={t('users.roles')} options={roleOptions} value={field.value ?? []} onChange={field.onChange} />}
        />
      </Field>
      <Field label={t('users.agentCode')} htmlFor="user-agent" required={roles.some((role) => AGENT_ROLES.includes(role))} error={errors.agentCode?.message}>
          <Input id="user-agent" placeholder={t('placeholder.agentCode')} inputMode="numeric" aria-invalid={!!errors.agentCode} {...form.register('agentCode')} />
      </Field>
      <ManagerField form={form} savedCode={savedCode} />
    </>
  )
}

function InviteDialog({ onClose, onInvited }: { onClose: () => void; onInvited: (url: string, addedToTree: boolean, name: string) => void }) {
  const form = useForm<InviteValues>({ resolver: zodResolver(inviteSchema), defaultValues: { email: '', name: '', roles: [], agentCode: '', managerCode: '' } })
  const invite = useMutation({
    mutationFn: ({ agentCode, managerCode, managerNeeded: _needed, ...values }: InviteValues) =>
      api.post<{ inviteUrl: string; addedToTree: boolean }>('/users/invite', { ...values, agentCode: agentCode || undefined, managerCode: managerCode || undefined }),
    onSuccess: ({ inviteUrl, addedToTree }, values) => onInvited(inviteUrl, addedToTree, values.name),
    onError: (error) => {
      const field = errorField(error, USER_FIELD_ERRORS)
      if (field) form.setError(field, { message: errorMessage(error) })
    },
  })
  return (
    <DialogForm onSubmit={form.handleSubmit((values) => invite.mutate(values))} onCancel={onClose} submitLabel={t('users.invite')} pending={invite.isPending} error={invite.isError && !errorField(invite.error, USER_FIELD_ERRORS) ? errorMessage(invite.error) : undefined}>
      <UserFormFields form={form} />
    </DialogForm>
  )
}

/** Decided 13/12/2026: "12 lead, 3 khách hàng" for the counts that are not zero. */
function codeChangeWhat(counts: CodeChangeCounts): string {
  const kinds = ['leads', 'clients', 'policies', 'tasks', 'requests'] as const
  return kinds
    .filter((kind) => counts[kind] > 0)
    .map((kind) => t(`users.codeChangeCount.${kind}`, { count: counts[kind] }))
    .join(', ')
}

/**
 * Decided 13/12/2026 (owner): changing an account's agent code moves the leads, clients, policies,
 * tasks and pending requests under the old code to the new one, so the change is confirmed first
 * with what will move.
 */
function codeChangeMessage(user: User, to: string, impact: { data?: CodeChangeImpact; isError: boolean }): string {
  const from = user.agentCode ?? ''
  const question = t('users.codeChangeConfirm', { name: user.name, from, to })
  if (impact.isError) return `${question} ${t('users.codeChangeUnknown', { from, to })}`
  if (!impact.data) return `${question} ${t('users.codeChangeCounting', { from })}`
  const what = codeChangeWhat(impact.data.counts)
  return `${question} ${what ? t('users.codeChangeMoves', { from, to, what }) : t('users.codeChangeNothing', { from })}`
}

function EditDialog({ user, onClose }: { user: User; onClose: () => void }) {
  const queryClient = useQueryClient()
  const form = useForm<InviteValues>({
    resolver: zodResolver(inviteSchema),
    defaultValues: { name: user.name, roles: user.roles, agentCode: user.agentCode ?? '', email: user.email, managerCode: '' },
  })
  // The edit waiting for the code change to be confirmed; the confirmation stays out of the URL
  const [confirming, setConfirming] = useState<InviteValues | null>(null)
  const impact = useQuery({ ...queries.userCodeChange(user.id), enabled: !!user.agentCode })
  const update = useMutation({
    mutationFn: ({ email, name, roles, agentCode, managerCode }: InviteValues) =>
      api.patch<{ addedToTree: boolean; moved?: CodeChangeCounts }>(`/users/${user.id}`, { ...(email !== user.email && { email }), name, roles, agentCode: agentCode || null, managerCode: managerCode || null }),
    onSuccess: async ({ addedToTree, moved }, values) => {
      await Promise.all([queryClient.invalidateQueries({ queryKey: keys.users }), queryClient.invalidateQueries({ queryKey: keys.agents })])
      const what = moved ? codeChangeWhat(moved) : ''
      if (moved) {
        // The leads and clients now sit under another code, so every list of them is stale
        await Promise.all([queryClient.invalidateQueries({ queryKey: keys.leads }), queryClient.invalidateQueries({ queryKey: keys.clients })])
        toast.success(t('toast.userCodeChanged', { name: values.name, to: values.agentCode }), what ? t('toast.userCodeChangedDetail', { what }) : undefined)
      } else if (addedToTree) toast.success(t('toast.userAddedToTree', { name: values.name }), t('toast.userAddedToTreeDetail'))
      else toast.success(t('toast.userUpdated', { name: user.name }))
      onClose()
    },
    onError: (error) => {
      const field = errorField(error, USER_FIELD_ERRORS)
      if (field) form.setError(field, { message: errorMessage(error) })
    },
  })
  const submit = (values: InviteValues) => {
    const code = values.agentCode.trim()
    if (user.agentCode && code && code !== user.agentCode) setConfirming(values)
    else update.mutate(values)
  }
  return (
    <>
      <DialogForm onSubmit={form.handleSubmit(submit)} onCancel={onClose} submitLabel={t('common.save')} pending={update.isPending} error={update.isError && !errorField(update.error, USER_FIELD_ERRORS) ? errorMessage(update.error) : undefined}>
        <UserFormFields form={form} emailHint={t('users.emailHint')} savedCode={user.agentCode} />
      </DialogForm>
      <ConfirmDialog
        message={confirming ? codeChangeMessage(user, confirming.agentCode.trim(), impact) : null}
        onConfirm={() => {
          if (confirming) update.mutate(confirming)
          setConfirming(null)
        }}
        onClose={() => setConfirming(null)}
      />
    </>
  )
}

const passwordSchema = z
  .object({
    password: z.string().min(8, t('validation.password')).max(128, t('validation.password')),
    confirm: z.string(),
  })
  .refine((values) => values.password === values.confirm, { path: ['confirm'], message: t('validation.passwordMatch') })
type PasswordValues = z.infer<typeof passwordSchema>

function SetPasswordDialog({ user, onClose }: { user: User; onClose: () => void }) {
  const form = useForm<PasswordValues>({ resolver: zodResolver(passwordSchema), defaultValues: { password: '', confirm: '' } })
  const change = useMutation({
    mutationFn: ({ password }: PasswordValues) => api.post(`/users/${user.id}/password`, { password }),
    onSuccess: () => {
      toast.success(t('toast.userPasswordChanged', { name: user.name }), t('toast.userPasswordDetail'))
      onClose()
    },
  })
  const { errors } = form.formState
  return (
    <DialogForm onSubmit={form.handleSubmit((values) => change.mutate(values))} onCancel={onClose} submitLabel={t('users.setPassword')} pending={change.isPending} error={change.isError ? errorMessage(change.error) : undefined}>
      <p className="mb-3 text-caption text-ink-meta">{t('users.setPasswordHint')}</p>
      <Field label={t('users.newPassword')} htmlFor="admin-new-password" error={errors.password?.message}>
        <Input id="admin-new-password" placeholder={t('placeholder.newPassword')} type="password" autoComplete="new-password" aria-invalid={!!errors.password} {...form.register('password')} />
      </Field>
      <Field label={t('users.confirmPassword')} htmlFor="admin-confirm-password" error={errors.confirm?.message}>
        <Input id="admin-confirm-password" placeholder={t('placeholder.confirmPassword')} type="password" autoComplete="new-password" aria-invalid={!!errors.confirm} {...form.register('confirm')} />
      </Field>
    </DialogForm>
  )
}

/**
 * Open question 12e: after someone leaves, what is still in their name, as the toast's second line.
 * Lead managers only; anyone else gets the usual line.
 */
async function leftWork(queryClient: QueryClient, agentCode: string | null | undefined): Promise<string> {
  if (!agentCode) return t('toast.userDisabledDetail')
  const work = await queryClient.fetchQuery({ ...queries.departedWork(), staleTime: 0 }).catch(() => null)
  const item = work?.items.find((entry) => entry.agentCode === agentCode)
  return item ? t('departed.toastDetail', { leads: item.openLeads, clients: item.clients }) : t('toast.userDisabledDetail')
}

const archiveSchema = z.object({ reason: z.string().trim().max(200) })
type ArchiveValues = z.infer<typeof archiveSchema>

/** USER-9, USER-10: archiving is for people who left; it says plainly what goes and what stays. */
function ArchiveDialog({ user, onClose, onArchived }: { user: User; onClose: () => void; onArchived: () => Promise<void> }) {
  const queryClient = useQueryClient()
  const form = useForm<ArchiveValues>({ resolver: zodResolver(archiveSchema), defaultValues: { reason: '' } })
  const archive = useMutation({
    mutationFn: ({ reason }: ArchiveValues) => api.post(`/users/${user.id}/archive`, { reason: reason || undefined }),
    onSuccess: async () => {
      await onArchived()
      toast.warning(t('toast.userArchived', { name: user.name }), await leftWork(queryClient, user.agentCode))
      onClose()
    },
  })
  const { errors } = form.formState
  return (
    <DialogForm onSubmit={form.handleSubmit((values) => archive.mutate(values))} onCancel={onClose} submitLabel={t('users.archive')} pending={archive.isPending} error={archive.isError ? errorMessage(archive.error) : undefined} danger>
      <p className="mb-3 text-link">{t('users.archiveHint')}</p>
      <Field label={t('users.archiveReason')} htmlFor="archive-reason" error={errors.reason?.message}>
        <Input id="archive-reason" placeholder={t('placeholder.archiveReason')} maxLength={200} {...form.register('reason')} />
      </Field>
    </DialogForm>
  )
}

type PendingAction = { kind: 'disable' | 'reactivate' | 'revoke' | 'mfaReset'; user: User }

export function UsersPage() {
  const { data: me } = useMe()
  const queryClient = useQueryClient()
  const url = useUrlState()
  const { page } = url
  const search = useListSearch(url)
  const q = search.committed
  const status = url.oneOf('status', STATUSES)
  const role = url.oneOf('role', TENANT_ROLES)
  const order = url.oneOf('order', ['asc', 'desc']) as 'asc' | 'desc' | ''
  const inviting = url.get('invite') === '1'
  const editId = url.get('edit')
  const passwordId = url.get('passwordFor')
  const [link, setLink] = useState<string | null>(null)
  const [pending, setPending] = useState<PendingAction | null>(null)
  const [resetting, setResetting] = useState<User | null>(null)
  const [resetLink, setResetLink] = useState<string | null>(null)
  const [reactivateLink, setReactivateLink] = useState<string | null>(null)
  const [archiving, setArchiving] = useState<User | null>(null)

  const params = { page, pageSize: url.pageSize, q, status, role, order }
  const users = useQuery(queries.users(params))
  const now = useNow()
  const presenceOf = usePresenceInfo((users.data?.items ?? []).filter((user) => user.status === 'ACTIVE').map((user) => user.id))
  /** K5: "Trực tuyến từ 08:15" / "Hoạt động 12 phút trước", for accounts that can sign in. */
  const activity = (user: User) => (user.status === 'ACTIVE' ? presenceText(presenceOf(user.id), now) : null)
  usePrefetchNextPage(queries.users, params, users.data)
  const refresh = () => queryClient.invalidateQueries({ queryKey: keys.users })
  useLeaveEmptyPage(url, users.data?.items.length)

  // The dialog state is only an id in the URL, so after a reload the user may not be on the current page
  const targetId = editId || passwordId
  const target = useQuery({ ...queries.user(targetId ?? ''), enabled: !!targetId })
  const targetFailed = target.isError
  useEffect(() => {
    if (targetFailed) url.set({ edit: null, passwordFor: null })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [targetFailed])

  const newLink = useMutation({
    mutationFn: (user: User) => api.post<{ inviteUrl: string }>(`/users/${user.id}/invite`),
    onSuccess: ({ inviteUrl }, user) => {
      setLink(inviteUrl)
      toast.info(t('toast.inviteRenewed', { name: user.name }), t('toast.inviteRenewedDetail'))
    },
    onError: (error) => toast.error(t('toast.inviteRenewFailed'), errorMessage(error)),
  })
  const createReset = useMutation({
    mutationFn: (user: User) => api.post<{ resetUrl: string }>(`/users/${user.id}/password-reset`),
    onSuccess: ({ resetUrl }, user) => {
      setResetting(null)
      setResetLink(resetUrl)
      toast.info(t('toast.resetLinkCreated', { name: user.name }))
    },
  })
  const act = useMutation({
    mutationFn: async ({ kind, user }: PendingAction): Promise<string | null> => {
      if (kind === 'revoke') await api.delete(`/users/${user.id}`)
      else if (kind === 'disable') await api.post(`/users/${user.id}/disable`)
      // USER-16: a lost phone
      else if (kind === 'mfaReset') await api.post(`/users/${user.id}/mfa/reset`)
      // USER-11: the old password is gone, so coming back means a new invite
      else return (await api.post<{ inviteUrl: string }>(`/users/${user.id}/reactivate`)).inviteUrl
      return null
    },
    onSuccess: async (inviteUrl, { kind, user }) => {
      await refresh()
      if (kind === 'reactivate') {
        setReactivateLink(inviteUrl)
        toast.success(t('toast.userReactivated', { name: user.name }), t('toast.userReactivatedDetail'))
      } else if (kind === 'mfaReset') toast.info(t('toast.mfaReset', { name: user.name }), t('toast.mfaResetDetail'))
      else if (kind === 'disable') toast.warning(t('toast.userDisabled', { name: user.name }), await leftWork(queryClient, user.agentCode))
      else toast.warning(t('toast.inviteRevoked', { name: user.name }))
      setPending(null)
    },
  })

  const confirmMessage: Record<PendingAction['kind'], 'users.confirmDisable' | 'users.confirmReactivate' | 'users.confirmRevoke' | 'users.confirmMfaReset'> = {
    mfaReset: 'users.confirmMfaReset',
    disable: 'users.confirmDisable',
    reactivate: 'users.confirmReactivate',
    revoke: 'users.confirmRevoke',
  }
  // ROLE-4: only a GAD can act on a GAD account
  const canManage = (user: User) => !user.roles.includes('GAD') || hasRole(me, 'GAD')

  const manageable = target.data && canManage(target.data) ? target.data : null
  const editing = editId ? manageable : null
  const settingPassword = passwordId && passwordId !== me?.user.id ? manageable : null

  const rowMenu = (user: User): RowMenuItem[] => {
    const archive = { label: t('users.archive'), danger: true, onSelect: () => setArchiving(user) }
    if (user.status === 'INVITED') {
      return [
        { label: t('users.newLink'), disabled: newLink.isPending, onSelect: () => newLink.mutate(user) },
        // USER-14: someone who once signed in has history, so they are archived rather than deleted
        user.lastLoginAt ? archive : { label: t('users.revoke'), danger: true, onSelect: () => setPending({ kind: 'revoke', user }) },
      ]
    }
    if (user.id === me?.user.id) return []
    const reactivate = { label: t('users.reactivate'), onSelect: () => setPending({ kind: 'reactivate', user }) }
    if (user.status === 'ARCHIVED') return [reactivate]
    if (user.status === 'DISABLED') return [reactivate, archive]
    return [
      { label: t('users.setPassword'), onSelect: () => url.set({ passwordFor: user.id }, { push: true }) },
      { label: t('users.resetPassword'), onSelect: () => setResetting(user) },
      ...(user.mfaEnabled ? [{ label: t('users.mfaReset'), onSelect: () => setPending({ kind: 'mfaReset', user }) }] : []),
      { label: t('users.disable'), danger: true, onSelect: () => setPending({ kind: 'disable', user }) },
      archive,
    ]
  }

  const actions = (user: User) => {
    if (!canManage(user)) return null
    const items = rowMenu(user)
    return (
      <span className="flex items-center gap-1">
        <Button variant="ghost" onClick={() => url.set({ edit: user.id }, { push: true })}>
          {t('users.edit')}
        </Button>
        {items.length > 0 && <RowMenu label={t('common.more')} items={items} />}
      </span>
    )
  }

  const roleBadges = (user: User) => (
    <span className="flex flex-wrap gap-1">
      {user.roles.map((role) => (
        <Badge key={role}>{tDynamic(`role.${role}`, role)}</Badge>
      ))}
    </span>
  )

  return (
    <>
      <PageHeader title={t('users.title')} action={<Button onClick={() => url.set({ invite: 1 }, { push: true })}>{t('users.invite')}</Button>} />
      {/* Open question 12e: who left with leads or clients still in their name */}
      {/* The notice may render nothing; the frame then hides, so it adds no gap */}
      {hasPermission(me, 'leads.manage') && (
        <Container className="flex-none pb-3 empty:hidden">
          <DepartedWorkNotice variant="users" />
        </Container>
      )}

      <FilterBand className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-end lg:flex-nowrap">
        <FilterField label={t('common.search')} className="lg:min-w-48 lg:flex-1">
          <SearchInput label={t('common.search')} placeholder={t('users.searchPlaceholder')} value={search.input} onValueChange={search.onChange} />
        </FilterField>
        <FilterField label={t('users.roles')} className="sm:w-52 sm:flex-none">
          <Select value={role} onChange={(event) => url.set({ role: event.target.value, page: null })}>
            <option value="">{t('audit.allRoles')}</option>
            {TENANT_ROLES.map((value) => (
              <option key={value} value={value}>
                {tDynamic(`role.${value}`, value)}
              </option>
            ))}
          </Select>
        </FilterField>
        <FilterField label={t('users.status')} className="sm:w-52 sm:flex-none">
          <Select value={status} onChange={(event) => url.set({ status: event.target.value, page: null })}>
            <option value="">{t('common.allStatuses')}</option>
            {STATUSES.map((value) => (
              <option key={value} value={value}>
                {tDynamic(`status.${value}`, value)}
              </option>
            ))}
          </Select>
        </FilterField>
        <ClearFilters active={!!(search.input || role || status)} onClear={() => url.set({ q: null, role: null, status: null, page: null })} />
      </FilterBand>

      <Card>
        {users.isPending && <Spinner />}
        {users.isError && <Alert className="m-4">{errorMessage(users.error)}</Alert>}
        {users.data && users.data.items.length === 0 && <EmptyState>{t('users.empty')}</EmptyState>}
        {users.data && users.data.items.length > 0 && (
          <>
            {/* Section 21.2: stacked cards on phones, a table on larger screens */}
            <ul className="divide-y divide-band md:hidden">
              {users.data.items.map((user) => (
                <li key={user.id} className="space-y-2 py-4">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="flex items-center gap-1.5 font-medium text-ink">
                        <PresenceDot status={presenceOf(user.id).status} label={activity(user) ?? undefined} />
                        {user.name}
                      </p>
                      <p className="truncate text-caption text-ink-meta">{user.email}</p>
                      {activity(user) && <p className="text-caption text-ink-meta">{activity(user)}</p>}
                    </div>
                    {statusBadge(user.status)}
                  </div>
                  {roleBadges(user)}
                  {user.agentCode && (
                    <p className="text-caption text-ink-meta">
                      {t('users.agentCode')}: {user.agentCode}
                    </p>
                  )}
                  {actions(user)}
                </li>
              ))}
            </ul>
            {/* The table from 768 px; it stays a direct child of the card, which then drops its padding */}
            <DataTable<User>
              className="hidden md:flex"
              rows={users.data.items}
              rowKey="id"
              loading={users.isPlaceholderData}
              minWidth={960}
              sort={{ key: 'lastLogin', order: order || null, onChange: (next) => url.set({ order: next, page: null }) }}
              columns={[
                {
                  key: 'name',
                  title: t('users.name'),
                  width: 240,
                  render: (_value, user) => (
                    <>
                      <p className="flex min-w-0 items-center gap-1.5 font-medium text-ink">
                        <PresenceDot status={presenceOf(user.id).status} label={activity(user) ?? undefined} />
                        <span title={user.name} className="truncate">
                          {user.name}
                        </span>
                      </p>
                      <p title={user.email} className="truncate text-ink-meta">{user.email}</p>
                      {activity(user) && <p className="truncate text-xs text-ink-meta">{activity(user)}</p>}
                    </>
                  ),
                },
                { key: 'roles', title: t('users.roles'), width: 230, render: (_value, user) => roleBadges(user) },
                {
                  key: 'agentCode',
                  title: t('users.agentCode'),
                  width: 110,
                  ellipsis: true,
                  render: (_value, user) => (
                    <span title={user.agentName === null ? t('users.agentNotOnTree') : (user.agentName ?? undefined)}>
                      {user.agentCode ?? '-'}
                      {user.agentName === null && <span className="ml-1 text-warning">{t('users.agentNotOnTreeMark')}</span>}
                    </span>
                  ),
                },
                // Decided 16/12/2026 (owner, table layout B): the usual state stays white; only what differs is filled
                { key: 'status', title: t('users.status'), width: 168, ...statusCell<User>((user) => (user.status === 'ACTIVE' ? { tone: 'ok', label: tDynamic(`status.${user.status}`, user.status), icon: CircleCheck } : badgeStatus(user.status === 'DISABLED' ? 'danger' : 'warning', tDynamic(`status.${user.status}`, user.status)))) },
                { key: 'lastLogin', title: t('users.lastLogin'), width: 190, className: 'whitespace-nowrap text-ink-meta', render: (_value, user) => formatDateTime(user.lastLoginAt) },
                { key: 'actions', title: t('common.actions'), width: 160, fixed: 'right', render: (_value, user) => actions(user) },
              ]}
            />
            <Pagination page={users.data.page} pageSize={users.data.pageSize} total={users.data.total} onPage={url.setPage} onPageSize={url.setPageSize} />
          </>
        )}
      </Card>

      <Dialog title={t('users.inviteTitle')} open={inviting} onClose={() => url.set({ invite: null })}>
        <InviteDialog
          onClose={() => url.set({ invite: null })}
          onInvited={(createdLink, addedToTree, name) => {
            url.set({ invite: null })
            setLink(createdLink)
            toast.success(t('toast.userInvited'), addedToTree ? t('toast.userInvitedTreeDetail', { name }) : t('toast.userInvitedDetail'))
            void refresh()
            if (addedToTree) void queryClient.invalidateQueries({ queryKey: keys.agents })
          }}
        />
      </Dialog>

      <Dialog title={t('users.editTitle')} open={!!editing} onClose={() => url.set({ edit: null })}>
        {editing && <EditDialog user={editing} onClose={() => url.set({ edit: null })} />}
      </Dialog>

      <Dialog title={t('users.inviteLinkTitle')} open={!!link} onClose={() => setLink(null)}>
        {link && <CopyLink url={link} hint={t('users.inviteLinkHint')} onClose={() => setLink(null)} />}
      </Dialog>

      <Dialog title={settingPassword ? t('users.setPasswordTitle', { name: settingPassword.name }) : ''} open={!!settingPassword} onClose={() => url.set({ passwordFor: null })}>
        {settingPassword && <SetPasswordDialog user={settingPassword} onClose={() => url.set({ passwordFor: null })} />}
      </Dialog>

      <Dialog title={t('users.reactivateLinkTitle')} open={!!reactivateLink} onClose={() => setReactivateLink(null)}>
        {reactivateLink && <CopyLink url={reactivateLink} hint={t('users.reactivateLinkHint')} onClose={() => setReactivateLink(null)} />}
      </Dialog>

      <Dialog title={archiving ? t('users.archiveTitle', { name: archiving.name }) : ''} open={!!archiving} onClose={() => setArchiving(null)}>
        {archiving && <ArchiveDialog user={archiving} onClose={() => setArchiving(null)} onArchived={refresh} />}
      </Dialog>

      <Dialog title={t('users.resetLinkTitle')} open={!!resetLink} onClose={() => setResetLink(null)}>
        {resetLink && <CopyLink url={resetLink} hint={t('users.resetLinkHint')} onClose={() => setResetLink(null)} />}
      </Dialog>

      <ConfirmDialog
        message={resetting ? t('users.confirmReset', { name: resetting.name }) : null}
        pending={createReset.isPending}
        error={createReset.isError ? errorMessage(createReset.error) : undefined}
        onConfirm={() => resetting && createReset.mutate(resetting)}
        onClose={() => {
          setResetting(null)
          createReset.reset()
        }}
      />

      <ConfirmDialog
        message={pending ? t(confirmMessage[pending.kind], { name: pending.user.name }) : null}
        danger={pending?.kind !== 'reactivate'}
        pending={act.isPending}
        error={act.error instanceof ApiError ? errorMessage(act.error) : undefined}
        onConfirm={() => pending && act.mutate(pending)}
        onClose={() => {
          setPending(null)
          act.reset()
        }}
      />
    </>
  )
}
