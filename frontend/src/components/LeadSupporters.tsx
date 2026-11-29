import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { formatDateTime, t } from '../i18n'
import { api, errorMessage } from '../lib/api'
import { keys, queries } from '../lib/queries'
import { toast } from '../lib/toast'
import type { LeadDetail, LeadSupporter } from '../lib/types'
import { hasRole } from '../auth/access'
import { useMe } from '../auth/useMe'
import { z } from 'zod'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { Button, ConfirmDialog, Container, Dialog, DialogForm, Field, Notice, Panel, PickField, Textarea } from './ui'

const reasonSchema = z.object({ reason: z.string().trim().max(500, t('validation.max500')) })

/** Decided 29/11/2026: whoever works the lead asks the director and Admin for a supporter. */
function RequestSupportDialog({ leadId, name, onClose }: { leadId: string; name: string; onClose: () => void }) {
  const queryClient = useQueryClient()
  const form = useForm<z.infer<typeof reasonSchema>>({ resolver: zodResolver(reasonSchema), defaultValues: { reason: '' } })
  const send = useMutation({
    mutationFn: ({ reason }: { reason: string }) => api.post(`/leads/${leadId}/support-requests`, { reason: reason || undefined }),
    onSuccess: async () => {
      await Promise.all([queryClient.invalidateQueries({ queryKey: keys.leads }), queryClient.invalidateQueries({ queryKey: keys.assignments })])
      toast.info(t('toast.supportRequested', { name }), t('toast.supportRequestedDetail'))
      onClose()
    },
  })
  const { errors } = form.formState
  return (
    <DialogForm onSubmit={form.handleSubmit((values) => send.mutate(values))} onCancel={onClose} submitLabel={t('support.requestSend')} pending={send.isPending} error={send.isError ? errorMessage(send.error) : undefined}>
      <p className="mb-3 text-caption text-ink-meta">{t('support.requestHint')}</p>
      <Field label={t('support.requestReason')} htmlFor="support-reason" error={errors.reason?.message}>
        <Textarea id="support-reason" rows={3} placeholder={t('support.requestReasonPlaceholder')} {...form.register('reason')} />
      </Field>
    </DialogForm>
  )
}

/**
 * "Người hỗ trợ" of a lead. Decided 29/11/2026: only the GA director and Admin add or remove
 * supporters; whoever works the lead sees who helps them and asks for help ("Yêu cầu hỗ trợ"),
 * which the director or Admin answers on "Duyệt yêu cầu" by picking someone. A supporter sees the
 * lead with its phone hidden by the API (PDP-3), comments, and changes nothing else; to leave they
 * ask the director, and keep supporting until approved. The director leaves at once.
 */
export function SupportTab({ detail }: { detail: LeadDetail }) {
  const { lead, supporters, canSupport, leaveRequestId, canRequestSupport, supportRequest } = detail
  const [asking, setAsking] = useState(false)
  const { data: me } = useMe()
  const director = hasRole(me, 'GAD')
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const refresh = () => queryClient.invalidateQueries({ queryKey: keys.leads })

  const [picked, setPicked] = useState<{ id: string; name: string } | null>(null)
  const [search, setSearch] = useState('')
  const candidates = useQuery({ ...queries.leadSupporterCandidates(lead.id, search.trim()), enabled: canSupport })
  const add = useMutation({
    mutationFn: (person: { id: string; name: string }) => api.post(`/leads/${lead.id}/supporters`, { userId: person.id }),
    onSuccess: async (_, person) => {
      setPicked(null)
      await refresh()
      toast.success(t('toast.supporterAdded', { person: person.name, name: lead.fullName }), t('toast.supporterAddedDetail'))
    },
  })

  // A confirmation for a removal stays out of the URL
  const [removing, setRemoving] = useState<LeadSupporter | null>(null)
  const leaving = !!removing && removing.userId === me?.user.id
  const remove = useMutation({
    mutationFn: (person: LeadSupporter) => api.delete<{ requested: boolean }>(`/leads/${lead.id}/supporters/${person.userId}`),
    onSuccess: async (result, person) => {
      setRemoving(null)
      // Decided 29/11/2026: leaving waits for the GA director
      if (result?.requested) {
        await refresh()
        toast.info(t('toast.leaveRequested', { name: lead.fullName }), t('toast.leaveRequestedDetail'))
        return
      }
      if (person.userId === me?.user.id && !detail.canWork && !canSupport) {
        // The lead is out of sight once a supporter has left
        toast.info(t('toast.supporterLeft', { name: lead.fullName }))
        await refresh()
        void navigate('/leads')
        return
      }
      await refresh()
      toast.success(t('toast.supporterRemoved', { person: person.name, name: lead.fullName }))
    },
  })

  const withdraw = useMutation({
    mutationFn: (id: string) => api.post(`/assignment-requests/${id}/cancel`, {}),
    onSuccess: async () => {
      await Promise.all([refresh(), queryClient.invalidateQueries({ queryKey: keys.assignments })])
      toast.info(t('toast.requestWithdrawn', { name: lead.fullName }))
    },
    onError: (error) => toast.error(t('toast.leaveWithdrawFailed'), errorMessage(error)),
  })

  return (
    <Container className="space-y-4 pb-8">
      <p className="text-caption text-ink-meta">{t('support.help')}</p>
      {canSupport ? (
        <Panel className="p-5">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-start">
            <div className="min-w-0 sm:w-80">
              <PickField
                id="support-pick"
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
            </div>
            <Button className="flex-none" disabled={!picked || add.isPending} onClick={() => picked && add.mutate(picked)}>
              {t('support.add')}
            </Button>
          </div>
          {/* The line is always there, so adding does not move the list below */}
          <p role={add.isError ? 'alert' : undefined} className="mt-1 min-h-[21px] text-caption text-alert">
            {add.isError ? errorMessage(add.error) : ''}
          </p>
        </Panel>
      ) : canRequestSupport ? (
        <Panel className="flex flex-col gap-3 p-5 sm:flex-row sm:items-center">
          <p className="min-w-0 flex-1 text-caption text-ink-body">{supportRequest ? t('support.requestPending') : t('support.requestIntro')}</p>
          {supportRequest ? (
            supportRequest.mine && (
              <Button variant="ghost" className="flex-none" disabled={withdraw.isPending} onClick={() => withdraw.mutate(supportRequest.id)}>
                {t('support.leaveWithdraw')}
              </Button>
            )
          ) : (
            <Button className="flex-none" onClick={() => setAsking(true)}>
              {t('support.request')}
            </Button>
          )}
        </Panel>
      ) : (
        <Notice>{t('support.readOnly')}</Notice>
      )}
      {supporters.length === 0 ? (
        <p className="text-caption text-ink-meta">{t('support.empty')}</p>
      ) : (
        <ul className="divide-y divide-band border-y border-band">
          {supporters.map((person) => {
            const self = person.userId === me?.user.id
            return (
              <li key={person.userId} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-3 text-caption">
                <span className="min-w-0 flex-1">
                  <span className="block font-medium text-ink-body">
                    {person.name}
                    {person.agentCode && <span className="ml-1 font-normal text-ink-meta tabular-nums">({person.agentCode})</span>}
                    {self && <span className="ml-1 font-normal text-ink-meta">{t('support.you')}</span>}
                  </span>
                  <span className="block text-ink-meta">
                    {person.addedByName ? t('support.addedBy', { name: person.addedByName, at: formatDateTime(person.addedAt) }) : t('support.addedAt', { at: formatDateTime(person.addedAt) })}
                  </span>
                </span>
                {self && leaveRequestId ? (
                  <span className="flex flex-none items-center gap-2">
                    <span className="text-ink-meta">{t('support.leavePending')}</span>
                    <Button variant="ghost" disabled={withdraw.isPending} onClick={() => withdraw.mutate(leaveRequestId)}>
                      {t('support.leaveWithdraw')}
                    </Button>
                  </span>
                ) : (
                  (canSupport || self) && (
                    <Button variant="ghost" className="flex-none" onClick={() => setRemoving(person)}>
                      {t(self ? (director ? 'support.leave' : 'support.leaveRequest') : 'support.remove')}
                    </Button>
                  )
                )}
              </li>
            )
          })}
        </ul>
      )}
      <Dialog title={t('support.requestTitle')} open={asking} onClose={() => setAsking(false)}>
        {asking && <RequestSupportDialog leadId={lead.id} name={lead.fullName} onClose={() => setAsking(false)} />}
      </Dialog>
      <ConfirmDialog
        message={removing ? (leaving ? t(director ? 'support.leaveConfirm' : 'support.leaveRequestConfirm') : t('support.removeConfirm', { name: removing.name })) : null}
        danger
        pending={remove.isPending}
        error={remove.isError ? errorMessage(remove.error) : undefined}
        onConfirm={() => removing && remove.mutate(removing)}
        onClose={() => {
          setRemoving(null)
          remove.reset()
        }}
      />
    </Container>
  )
}
