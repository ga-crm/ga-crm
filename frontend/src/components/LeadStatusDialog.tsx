import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { Alert, ChoiceChips, Dialog, DialogForm, Field, Input, Select, Spinner } from './ui'
import { t, tDynamic } from '../i18n'
import { api, ApiError, errorMessage } from '../lib/api'
import { fromLocalInput, leadChoices, toLocalInput } from '../lib/leadLabels'
import { useLeadOptions } from '../lib/leadOptions'
import { keys, queries } from '../lib/queries'
import { toast } from '../lib/toast'
import { LEAD_WORK_STAGES } from '../lib/types'
import type { LeadDetail, LeadOption, LeadOptionKind } from '../lib/types'

/** Errors the form shows under a field rather than at its foot. */
const FIELD_ERRORS = ['interest_locked']

/** OPT-8: a picker offers the shown values, plus the hidden one this lead still carries. */
function choicesFor(catalogue: ReturnType<typeof useLeadOptions>, kind: LeadOptionKind, current?: string | null): LeadOption[] {
  const shown = catalogue.active(kind)
  if (!current || shown.some((option) => option.code === current)) return shown
  const kept = catalogue.all(kind).find((option) => option.code === current)
  return kept ? [...shown, kept] : shown
}

/**
 * Decided 10/12/2026 (owner), widened 16/12/2026 to the detail page's whole box (stage and next
 * action too): the lead list's row action. It updates the two fields the agent
 * reports, "Nhu cầu" (interest: what the customer wants) and "Kết quả chăm sóc" (care status: how
 * far the care has gone); the stage follows them on the server (LEAD-19, OPT-7). The rules of the
 * detail page's status box apply: a lost reason from the GA's list for "Chốt xịt", the interest
 * locked once final (LEAD-14). "Đã chốt" goes on to the client form (`onWon`), which turns the lead
 * into a client. The lead in the URL (`status`) reopens it after a reload.
 */
export function LeadStatusDialog({ leadId, onClose, onWon, onReleased }: { leadId: string | null; onClose: () => void; onWon: (leadId: string) => void; /** The lead went back to the pool (decided 27/11/2026); the detail page leaves it when its agent no longer sees it. */ onReleased?: () => void }) {
  const detail = useQuery({ ...queries.lead(leadId ?? ''), enabled: !!leadId })
  // The id is no longer a lead this user can open: nothing to edit
  const gone = detail.isError && detail.error instanceof ApiError && detail.error.status === 404
  return (
    <Dialog size="lg" title={detail.data ? t('leads.editStatusTitle', { name: detail.data.lead.fullName }) : t('leads.updateStatus')} description={t('leads.editStatusHint')} open={!!leadId && !gone} onClose={onClose}>
      {detail.isPending && <Spinner />}
      {detail.isError && !gone && <Alert className="m-4">{errorMessage(detail.error)}</Alert>}
      {detail.data && <StatusFields key={detail.data.lead.updatedAt} detail={detail.data} onClose={onClose} onWon={onWon} onReleased={onReleased} />}
    </Dialog>
  )
}

function StatusFields({ detail, onClose, onWon, onReleased }: { detail: LeadDetail; onClose: () => void; onWon: (leadId: string) => void; onReleased?: () => void }) {
  const catalogue = useLeadOptions()
  const queryClient = useQueryClient()
  const { lead, interestLocked } = detail
  // Decided 16/12/2026 (owner): the four fields of the detail page's "Cập nhật trạng thái" box
  const initial = {
    interest: lead.interest ?? '',
    careStatus: lead.careStatus ?? '',
    stage: lead.stage,
    nextActionAt: toLocalInput(lead.nextActionAt),
  }
  const [values, setValues] = useState(initial)
  const set = (patch: Partial<typeof initial>) => setValues((current) => ({ ...current, ...patch }))
  const changed = (Object.keys(initial) as (keyof typeof initial)[]).filter((key) => values[key] !== initial[key])
  // Decided 10/12/2026: "Đã chốt" on a lead that is not a client yet goes on to the client form
  const toClient = values.careStatus === 'WON' && values.careStatus !== initial.careStatus && !detail.link
  const stageOptions = LEAD_WORK_STAGES.includes(lead.stage) ? LEAD_WORK_STAGES : [lead.stage, ...LEAD_WORK_STAGES]

  const save = useMutation({
    mutationFn: async () => {
      // Only what changed, so an unrelated lock cannot get in the way; the care status of a lead
      // turning into a client is set with the client, in the next step
      const body: Record<string, unknown> = {}
      for (const key of changed.filter((key) => !(toClient && key === 'careStatus'))) body[key] = key === 'nextActionAt' ? (values.nextActionAt ? fromLocalInput(values.nextActionAt) : null) : values[key] || null
      if (toClient) {
        if (Object.keys(body).length) await api.patch(`/leads/${lead.id}`, body)
        return { released: false, next: true }
      }
      return { ...(await api.patch<{ released?: boolean }>(`/leads/${lead.id}`, body)), next: false }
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
      else if (values.stage !== initial.stage) toast.success(t('toast.stageChanged', { value: tDynamic(`stage.${values.stage}`, values.stage) }))
      else if (values.nextActionAt !== initial.nextActionAt) toast.success(t(values.nextActionAt ? 'toast.nextActionSet' : 'toast.nextActionCleared'), values.nextActionAt ? t('toast.nextActionSetDetail') : undefined)
      else toast.success(t('toast.leadStatusUpdated'))
      onClose()
      if (result.released) onReleased?.()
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
      submitDisabled={changed.length === 0 && t('form.nothingChanged')}
      error={save.isError && !FIELD_ERRORS.includes(failure ?? '') ? errorMessage(save.error) : undefined}
    >
      {/* Decided 15/12/2026 (owner): Chốt xịt asks for no reason. Decided 16/12/2026 (owner, form
          layout B): both are chips coloured as in the list */}
      <Field label={t('leads.interest')} error={fieldError('interest_locked') ?? (interestLocked ? t('errors.interest_locked') : undefined)}>
        <ChoiceChips id="row-status-interest" label={t('leads.interest')} value={values.interest} disabled={interestLocked} options={leadChoices('interest', choicesFor(catalogue, 'interest', lead.interest))} onChange={(interest) => set({ interest })} />
      </Field>
      <Field label={t('leads.care')} hint={toClient ? t('leads.wonNext') : undefined}>
        <ChoiceChips id="row-status-care" label={t('leads.care')} value={values.careStatus} options={leadChoices('care_status', choicesFor(catalogue, 'care_status', lead.careStatus))} onChange={(careStatus) => set({ careStatus })} />
      </Field>
      <div className="grid gap-x-4 sm:grid-cols-2">
        <Field label={t('leads.stage')} htmlFor="row-status-stage">
          <Select id="row-status-stage" value={values.stage} onChange={(event) => set({ stage: event.target.value as typeof lead.stage })}>
            {stageOptions.map((value) => (
              <option key={value} value={value}>
                {tDynamic(`stage.${value}`, value)}
              </option>
            ))}
          </Select>
        </Field>
        <Field label={t('leads.nextAction')} htmlFor="row-status-next">
          <Input id="row-status-next" type="datetime-local" value={values.nextActionAt} onChange={(event) => set({ nextActionAt: event.target.value })} />
        </Field>
      </div>
    </DialogForm>
  )
}
