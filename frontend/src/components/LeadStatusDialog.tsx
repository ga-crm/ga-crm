import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { LostReasonPicker } from './OptionPicker'
import { Alert, Dialog, DialogForm, Field, Input, Select, Spinner } from './ui'
import { t } from '../i18n'
import { api, ApiError, errorMessage } from '../lib/api'
import { useKeepsLostReasons, useLeadOptions } from '../lib/leadOptions'
import { keys, queries } from '../lib/queries'
import { toast } from '../lib/toast'
import type { LeadDetail, LeadOption, LeadOptionKind } from '../lib/types'

/** Errors the form shows under a field rather than at its foot. */
const FIELD_ERRORS = ['lost_reason_required', 'unknown_option', 'interest_locked']

/** OPT-8: a picker offers the shown values, plus the hidden one this lead still carries. */
function choicesFor(catalogue: ReturnType<typeof useLeadOptions>, kind: LeadOptionKind, current?: string | null): LeadOption[] {
  const shown = catalogue.active(kind)
  if (!current || shown.some((option) => option.code === current)) return shown
  const kept = catalogue.all(kind).find((option) => option.code === current)
  return kept ? [...shown, kept] : shown
}

/**
 * Decided 10/12/2026 (owner): the lead list's row action. It updates the two fields the agent
 * reports, "Nhu cầu" (interest: what the customer wants) and "Kết quả chăm sóc" (care status: how
 * far the care has gone); the stage follows them on the server (LEAD-19, OPT-7). The rules of the
 * detail page's status box apply: a lost reason from the GA's list for "Chốt xịt", the interest
 * locked once final (LEAD-14). "Đã chốt" goes on to the client form (`onWon`), which turns the lead
 * into a client. The lead in the URL (`status`) reopens it after a reload.
 */
export function LeadStatusDialog({ leadId, onClose, onWon }: { leadId: string | null; onClose: () => void; onWon: (leadId: string) => void }) {
  const detail = useQuery({ ...queries.lead(leadId ?? ''), enabled: !!leadId })
  // The id is no longer a lead this user can open: nothing to edit
  const gone = detail.isError && detail.error instanceof ApiError && detail.error.status === 404
  return (
    <Dialog size="lg" title={detail.data ? t('leads.editStatusTitle', { name: detail.data.lead.fullName }) : t('leads.editStatus')} description={t('leads.editStatusHint')} open={!!leadId && !gone} onClose={onClose}>
      {detail.isPending && <Spinner />}
      {detail.isError && !gone && <Alert className="m-4">{errorMessage(detail.error)}</Alert>}
      {detail.data && <StatusFields key={detail.data.lead.updatedAt} detail={detail.data} onClose={onClose} onWon={onWon} />}
    </Dialog>
  )
}

function StatusFields({ detail, onClose, onWon }: { detail: LeadDetail; onClose: () => void; onWon: (leadId: string) => void }) {
  const catalogue = useLeadOptions()
  const queryClient = useQueryClient()
  const keepsReasons = useKeepsLostReasons()
  const { lead, interestLocked } = detail
  const initial = {
    interest: lead.interest ?? '',
    careStatus: lead.careStatus ?? '',
    lostReason: lead.lostReason ?? '',
  }
  const [values, setValues] = useState(initial)
  const set = (patch: Partial<typeof initial>) => setValues((current) => ({ ...current, ...patch }))
  const changed = (Object.keys(initial) as (keyof typeof initial)[]).filter((key) => values[key] !== initial[key])
  const dropped = values.careStatus === 'DROPPED'
  // Decided 10/12/2026: "Đã chốt" on a lead that is not a client yet goes on to the client form
  const toClient = values.careStatus === 'WON' && !detail.link

  const save = useMutation({
    mutationFn: async () => {
      if (toClient) {
        // The interest is kept now; the care status is set with the client
        if (values.interest !== initial.interest) await api.patch(`/leads/${lead.id}`, { interest: values.interest })
        return { released: false, next: true }
      }
      // Only what changed, so an unrelated lock cannot get in the way
      return { ...(await api.patch<{ released?: boolean }>(`/leads/${lead.id}`, Object.fromEntries(changed.map((key) => [key, values[key] || null])))), next: false }
    },
    onSuccess: async (result) => {
      await queryClient.invalidateQueries({ queryKey: keys.leads })
      if (result.next) {
        onWon(lead.id)
        return
      }
      // Decided 27/11/2026: a dropped or uninterested lead goes back to the pool
      if (result.released) toast.info(t('toast.leadReleased', { name: lead.fullName }), t('toast.leadReleasedDetail'))
      else if (values.careStatus !== initial.careStatus) toast.success(t('toast.careChanged', { value: catalogue.label('care_status', values.careStatus) }))
      else if (values.interest !== initial.interest) toast.success(t('toast.interestChanged', { value: catalogue.label('interest', values.interest) }))
      else toast.success(t('toast.leadStatusUpdated'))
      onClose()
    },
  })

  const failure = save.error instanceof ApiError ? save.error.code : null
  const fieldError = (...codes: string[]) => (failure && codes.includes(failure) ? errorMessage(save.error) : undefined)

  return (
    <DialogForm
      onSubmit={(event) => {
        event.preventDefault()
        save.mutate()
      }}
      onCancel={onClose}
      submitLabel={t(toClient ? 'leads.convertNext' : 'common.save')}
      pending={save.isPending}
      submitDisabled={changed.length === 0}
      error={save.isError && !FIELD_ERRORS.includes(failure ?? '') ? errorMessage(save.error) : undefined}
    >
      {/* Every field stays in place; the reason is disabled unless it is needed, so nothing jumps */}
      <div className="grid gap-x-4 sm:grid-cols-2">
        <Field label={t('leads.interest')} htmlFor="row-status-interest" error={fieldError('interest_locked') ?? (interestLocked ? t('errors.interest_locked') : undefined)}>
          <Select id="row-status-interest" value={values.interest} disabled={interestLocked} onChange={(event) => set({ interest: event.target.value })}>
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
        <Field label={t('leads.care')} htmlFor="row-status-care" hint={toClient ? t('leads.wonNext') : undefined}>
          <Select id="row-status-care" value={values.careStatus} onChange={(event) => set({ careStatus: event.target.value })}>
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
        <div className="sm:col-span-2">
          <Field label={t('leads.lostReason')} htmlFor="row-status-reason" required={dropped} hint={keepsReasons ? t('leads.lostReasonKeeperHint') : undefined} error={fieldError('lost_reason_required', 'unknown_option')}>
            {dropped ? (
              <LostReasonPicker id="row-status-reason" invalid={!!fieldError('lost_reason_required', 'unknown_option')} value={values.lostReason} onChange={(lostReason) => set({ lostReason })} />
            ) : (
              <Input id="row-status-reason" disabled value={values.lostReason} placeholder={t('leads.lostReasonOnlyDropped')} readOnly />
            )}
          </Field>
        </div>
      </div>
    </DialogForm>
  )
}
