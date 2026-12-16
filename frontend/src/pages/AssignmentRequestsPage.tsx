import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Trash2 } from 'lucide-react'
import { hasRole, runsGa } from '../auth/access'
import { useMe } from '../auth/useMe'
import { Alert, Badge, Button, Card, ConfirmDialog, Dialog, DialogForm, EmptyState, Field, FilterBand, FilterField, PageHeader, PickField, Select, Spinner } from '../components/ui'
import { DataTable } from '../components/DataTable'
import { formatDateTime, t, tDynamic } from '../i18n'
import { api, errorMessage } from '../lib/api'
import { keys, queries } from '../lib/queries'
import { toast } from '../lib/toast'
import type { AssignmentRequest, AssignmentStatus } from '../lib/types'
import { useUrlState } from '../lib/useUrlState'
import { badgeStatus, statusCell } from '../lib/statusCell'
import { StatusText } from '../components/StatusCell'

const STATUSES: AssignmentStatus[] = ['PENDING', 'APPROVED', 'REJECTED', 'CANCELLED']
/** How many customer names a row shows before "+N". */
const SHOWN_NAMES = 3

/** Decided 29/11/2026: a request for a supporter is answered by picking who helps. */
function PickSupporterDialog({ request, onClose }: { request: AssignmentRequest; onClose: () => void }) {
  const lead = request.records[0]
  const queryClient = useQueryClient()
  const [search, setSearch] = useState('')
  const [picked, setPicked] = useState<{ id: string; name: string } | null>(null)
  const candidates = useQuery(queries.leadSupporterCandidates(lead.id, search.trim()))
  const approve = useMutation({
    mutationFn: () => api.post(`/assignment-requests/${request.id}/approve`, { userId: picked?.id }),
    onSuccess: async () => {
      await Promise.all([queryClient.invalidateQueries({ queryKey: keys.assignments }), queryClient.invalidateQueries({ queryKey: keys.leads })])
      toast.success(t('assignments.approvedSupport', { person: picked?.name ?? '-', name: lead.name ?? '-' }))
      onClose()
    },
  })
  return (
    <DialogForm
      onSubmit={(event) => {
        event.preventDefault()
        if (picked) approve.mutate()
      }}
      onCancel={onClose}
      submitLabel={t('assignments.addSupporter')}
      pending={approve.isPending}
      submitDisabled={!picked}
      error={approve.isError ? errorMessage(approve.error) : undefined}
    >
      <p className="mb-3 text-caption text-ink-meta">{t('assignments.pickSupporterHint', { name: lead.name ?? '-' })}</p>
      {request.reason && <p className="mb-3 rounded-md bg-chrome px-3 py-2 text-caption text-ink-body">{request.reason}</p>}
      <Field label={t('support.pick')} htmlFor="request-supporter">
        <PickField
          id="request-supporter"
          label={t('support.pick')}
          value={picked?.id ?? ''}
          valueLabel={picked?.name}
          placeholder={t('support.pickPlaceholder')}
          options={(candidates.data?.items ?? []).map((person) => ({ value: person.id, label: person.name, meta: person.agentCode ?? undefined }))}
          search={search}
          onSearchChange={setSearch}
          searchPlaceholder={t('support.search')}
          loading={candidates.isPending}
          empty={candidates.isError ? errorMessage(candidates.error) : t('support.noMatch')}
          onChange={(id) => {
            const person = candidates.data?.items.find((item) => item.id === id)
            setPicked(person ? { id: person.id, name: person.name } : null)
            setSearch('')
          }}
        />
      </Field>
    </DialogForm>
  )
}

const tone = (status: AssignmentStatus) => (status === 'PENDING' ? 'warning' : status === 'APPROVED' ? 'success' : 'muted')

/**
 * Decided 27/11/2026, widened 29/11/2026: "Duyệt yêu cầu". The GA director approves or refuses what
 * others ask for: assignments from Admin and line managers, and a supporter's wish to leave a lead.
 * Everyone else follows their own requests and may withdraw one.
 */
export function AssignmentRequestsPage() {
  const { data: me } = useMe()
  // Decided 04/12/2026: the director and Admin decide every request
  const director = runsGa(me)
  // Decided 29/11/2026: Admin answers requests for a supporter too
  const supportDecider = director || hasRole(me, 'ADMIN')
  const [picking, setPicking] = useState<AssignmentRequest | null>(null)
  const url = useUrlState()
  const status = url.oneOf('status', [...STATUSES, 'ALL'] as const) || 'PENDING'
  const requests = useQuery(queries.assignmentRequests(status === 'ALL' ? undefined : status))
  const queryClient = useQueryClient()
  const refresh = () => Promise.all([queryClient.invalidateQueries({ queryKey: keys.assignments }), queryClient.invalidateQueries({ queryKey: keys.leads }), queryClient.invalidateQueries({ queryKey: keys.clients })])

  // Refusing and withdrawing are confirmed, and stay out of the URL
  const [confirming, setConfirming] = useState<{ request: AssignmentRequest; action: 'reject' | 'cancel' } | null>(null)
  const approve = useMutation({
    mutationFn: (request: AssignmentRequest) => api.post<{ assigned: number }>(`/assignment-requests/${request.id}/approve`),
    onSuccess: async (_, request) => {
      await refresh()
      if (request.kind === 'LEAVE_SUPPORT') toast.success(t('assignments.approvedLeave', { person: request.requestedBy ?? '-', name: request.records[0]?.name ?? '-' }))
      else toast.success(t('assignments.approved', { count: request.records.length, name: request.to?.name ?? t('assignments.pool') }))
    },
    onError: (error) => toast.error(t('assignments.approveFailed'), errorMessage(error)),
  })
  const decide = useMutation({
    mutationFn: ({ request, action }: { request: AssignmentRequest; action: 'reject' | 'cancel' }) => api.post(`/assignment-requests/${request.id}/${action}`, {}),
    onSuccess: async (_, { action }) => {
      setConfirming(null)
      await refresh()
      toast.info(t(action === 'reject' ? 'assignments.rejected' : 'assignments.cancelled'))
    },
  })

  const items = requests.data?.items ?? []
  return (
    <>
      <PageHeader title={t('assignments.title')} subtitle={t(director ? 'assignments.subtitleDirector' : 'assignments.subtitleOwn')} />
      <FilterBand className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <FilterField label={t('assignments.status')} className="sm:w-56 sm:flex-none">
          <Select value={status} onChange={(event) => url.set({ status: event.target.value === 'PENDING' ? null : event.target.value })}>
            {STATUSES.map((value) => (
              <option key={value} value={value}>
                {tDynamic(`assignments.status.${value}`, value)}
              </option>
            ))}
            <option value="ALL">{t('assignments.statusAll')}</option>
          </Select>
        </FilterField>
      </FilterBand>
      <Card>
        {requests.isPending && <Spinner />}
        {requests.isError && <Alert>{errorMessage(requests.error)}</Alert>}
        {requests.data && items.length === 0 && <EmptyState>{t(director ? 'assignments.emptyDirector' : 'assignments.emptyOwn')}</EmptyState>}
        {items.length > 0 && (
          <DataTable<AssignmentRequest>
            rows={items}
            rowKey="id"
            minWidth={1180}
            columns={[
              { key: 'sentAt', title: t('assignments.sentAt'), width: 128, className: 'tabular-nums', render: (_value, request) => formatDateTime(request.createdAt) },
              { key: 'sentBy', title: t('assignments.sentBy'), width: 144, ellipsis: true, render: (_value, request) => <span title={request.requestedBy ?? undefined}>{request.requestedBy ?? '-'}</span> },
              {
                key: 'customers',
                title: t('assignments.customers'),
                width: 192,
                render: (_value, request) => {
                  const shown = request.records.slice(0, SHOWN_NAMES)
                  const more = request.records.length - shown.length
                  return (
                    <span className="block truncate">
                      {shown.map((record, index) => (
                        <span key={record.id}>
                          {index > 0 && ', '}
                          {record.deleted ? (
                            // Decided 16/12/2026: a lead deleted since has no page to open
                            <span className="inline-flex max-w-full items-center gap-1 align-middle text-ink-meta" title={t('assignments.recordDeletedHint')}>
                              <span className="flex flex-none">
                                <Badge tone="muted" icon={Trash2} title={t('assignments.recordDeletedHint')}>
                                  {t('assignments.recordDeleted')}
                                </Badge>
                              </span>
                              <span className="min-w-0 truncate line-through">{record.name ?? '-'}</span>
                            </span>
                          ) : director || (request.kind === 'SUPPORT' && supportDecider) ? (
                            <Link to={request.kind === 'CLIENT' ? `/clients/${record.id}` : request.kind === 'LEAD' ? `/leads/${record.id}` : `/leads/${record.id}?tab=support`}>{record.name ?? '-'}</Link>
                          ) : (
                            (record.name ?? '-')
                          )}
                        </span>
                      ))}
                      {more > 0 && <span className="text-ink-meta">{t('assignments.more', { count: more })}</span>}
                    </span>
                  )
                },
              },
              {
                key: 'content',
                title: t('assignments.content'),
                width: 240,
                render: (_value, request) => (
                  <>
                    <span className="block">
                      {t(request.kind === 'SUPPORT' ? 'assignments.kindSupport' : request.kind === 'LEAVE_SUPPORT' ? 'assignments.kindLeave' : request.kind === 'LEAD' ? 'assignments.kindLead' : 'assignments.kindClient', { count: request.records.length })}
                    </span>
                    {request.reason && (
                      <span className="block truncate text-ink-meta" title={request.reason}>
                        {request.reason}
                      </span>
                    )}
                  </>
                ),
              },
              {
                key: 'to',
                title: t('assignments.to'),
                width: 144,
                // The old cell cut the text without a tooltip
                ellipsis: { showTitle: false },
                render: (_value, request) =>
                  request.kind === 'SUPPORT' ? t('assignments.supportTo') : request.kind === 'LEAVE_SUPPORT' ? t('assignments.leaveTo') : request.to ? `${request.to.name ?? request.to.code} (${request.to.code})` : t('assignments.pool'),
              },
              {
                key: 'status',
                title: t('assignments.status'),
                width: 128,
                // Decided 16/12/2026 (owner, table layout B): the status fills its cell; the note stays under it
                onCell: statusCell<AssignmentRequest>((request) => badgeStatus(tone(request.status), '')).onCell,
                render: (_value, request) => (
                  <>
                    <StatusText status={badgeStatus(tone(request.status), tDynamic(`assignments.status.${request.status}`, request.status))} />
                    {request.note && <span className="mt-1 block truncate text-ink-meta" title={request.note}>{request.note}</span>}
                    {/* Decided 16/12/2026: cancelled because every lead it named was deleted */}
                    {!request.note && request.status === 'CANCELLED' && request.records.every((record) => record.deleted) && (
                      <span className="mt-1 block truncate text-ink-meta">{t('assignments.cancelledLeadDeleted')}</span>
                    )}
                  </>
                ),
              },
              {
                key: 'actions',
                width: 240,
                fixed: 'right',
                render: (_value, request) => {
                  const pending = request.status === 'PENDING'
                  return (
                    <>
                      {pending && (request.kind === 'SUPPORT' ? supportDecider : director) && (
                        <span className="flex justify-end gap-2">
                          <Button variant="ghost" onClick={() => setConfirming({ request, action: 'reject' })}>
                            {t('assignments.reject')}
                          </Button>
                          {request.kind === 'SUPPORT' ? (
                            <Button onClick={() => setPicking(request)}>{t('assignments.addSupporter')}</Button>
                          ) : (
                            <Button disabled={approve.isPending} onClick={() => approve.mutate(request)}>
                              {t('assignments.approve')}
                            </Button>
                          )}
                        </span>
                      )}
                      {pending && !(request.kind === 'SUPPORT' ? supportDecider : director) && (
                        <span className="flex justify-end">
                          <Button variant="ghost" onClick={() => setConfirming({ request, action: 'cancel' })}>
                            {t('assignments.cancel')}
                          </Button>
                        </span>
                      )}
                    </>
                  )
                },
              },
            ]}
          />
        )}
      </Card>
      <Dialog title={t('assignments.pickSupporterTitle')} open={!!picking} onClose={() => setPicking(null)}>
        {picking && <PickSupporterDialog request={picking} onClose={() => setPicking(null)} />}
      </Dialog>
      <ConfirmDialog
        message={confirming ? (confirming.request.kind === 'SUPPORT' ? t(confirming.action === 'reject' ? 'assignments.rejectSupportConfirm' : 'assignments.cancelSupportConfirm') : confirming.request.kind === 'LEAVE_SUPPORT' ? t(confirming.action === 'reject' ? 'assignments.rejectLeaveConfirm' : 'assignments.cancelLeaveConfirm') : t(confirming.action === 'reject' ? 'assignments.rejectConfirm' : 'assignments.cancelConfirm', { count: confirming.request.records.length })) : null}
        danger
        pending={decide.isPending}
        error={decide.isError ? errorMessage(decide.error) : undefined}
        onConfirm={() => confirming && decide.mutate(confirming)}
        onClose={() => {
          setConfirming(null)
          decide.reset()
        }}
      />
    </>
  )
}
