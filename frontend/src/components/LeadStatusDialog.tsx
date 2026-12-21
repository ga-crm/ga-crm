import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { LeadStagePicker } from './LeadStatusHeader'
import { Alert, Button, ChoiceChips, Dialog, DialogForm, Field, Input, Notice, Spinner } from './ui'
import { formatDateTime, t, tDynamic } from '../i18n'
import { api, ApiError, errorMessage } from '../lib/api'
import { leadChoices } from '../lib/leadLabels'
import { useLeadOptions } from '../lib/leadOptions'
import { keys, queries } from '../lib/queries'
import { toast } from '../lib/toast'
import { APPLICATION_NO, POLICY_NO, stageAfterChoice } from '../lib/leadStages'
import { LEAD_WORK_STAGES } from '../lib/types'
import type { LeadDetail, LeadOption, LeadOptionKind } from '../lib/types'

/** OPT-8: a picker offers the shown values, plus the hidden one this lead still carries. */
function choicesFor(catalogue: ReturnType<typeof useLeadOptions>, kind: LeadOptionKind, current?: string | null): LeadOption[] {
  const shown = catalogue.active(kind)
  if (!current || shown.some((option) => option.code === current)) return shown
  const kept = catalogue.all(kind).find((option) => option.code === current)
  return kept ? [...shown, kept] : shown
}

/**
 * Decided 10/12/2026 (owner), widened 16/12/2026 to the detail page's whole box: the lead list's row
 * action. Decided 20/12/2026 (owner, way B): the next contact is set only in "Ghi nhận chăm sóc", so
 * this form shows it and no longer edits it. It updates the two fields the agent
 * reports, "Nhu cầu" (interest: what the customer wants) and "Kết quả chăm sóc" (care status: how
 * far the care has gone); the stage follows them on the server (LEAD-19, OPT-7). The rules of the
 * detail page's status box apply: a lost reason from the GA's list for "Chốt xịt", the interest
 * locked once final (LEAD-14). "Đã chốt" goes on to the client form (`onWon`), which turns the lead
 * into a client. The lead in the URL (`status`) reopens it after a reload.
 */
export function LeadStatusDialog({ leadId, onClose, onWon, onReleased, onCare }: { leadId: string | null; onClose: () => void; onWon: (leadId: string) => void; /** The lead went back to the pool (decided 27/11/2026); the detail page leaves it when its agent no longer sees it. */ onReleased?: () => void; /** Opens "Ghi nhận chăm sóc" for the lead in place of this box. */ onCare?: (leadId: string) => void }) {
  const detail = useQuery({ ...queries.lead(leadId ?? ''), enabled: !!leadId })
  // The id is no longer a lead this user can open: nothing to edit
  const gone = detail.isError && detail.error instanceof ApiError && detail.error.status === 404
  return (
    <Dialog size="xl" title={detail.data ? t('leads.editStatusTitle', { name: detail.data.lead.fullName }) : t('leads.updateStatus')} description={t('leads.editStatusHint')} open={!!leadId && !gone} onClose={onClose}>
      {detail.isPending && <Spinner />}
      {detail.isError && !gone && <Alert className="m-4">{errorMessage(detail.error)}</Alert>}
      {detail.data && <StatusFields key={detail.data.lead.updatedAt} detail={detail.data} onClose={onClose} onWon={onWon} onReleased={onReleased} onCare={onCare} />}
    </Dialog>
  )
}

function StatusFields({ detail, onClose, onWon, onReleased, onCare }: { detail: LeadDetail; onClose: () => void; onWon: (leadId: string) => void; onReleased?: () => void; onCare?: (leadId: string) => void }) {
  const catalogue = useLeadOptions()
  const queryClient = useQueryClient()
  const { lead } = detail
  // Decided 16/12/2026 (owner): the fields of the detail page's "Cập nhật trạng thái" box
  const initial = {
    interest: lead.interest ?? '',
    careStatus: lead.careStatus ?? '',
    stage: lead.stage,
    // An old reason stays in the history; a new drop asks again
    lostReason: (lead.careStatus === 'DROPPED' && lead.lostReason) || '',
    applicationNo: lead.applicationNo ?? '',
    policyNo: lead.policyNo ?? '',
  }
  const [values, setValues] = useState(initial)
  const set = (patch: Partial<typeof initial>) => setValues((current) => ({ ...current, ...patch }))
  const changed = (Object.keys(initial) as (keyof typeof initial)[]).filter((key) => values[key] !== initial[key])
  // Decided 10/12/2026: "Đã chốt" on a lead that is not a client yet goes on to the client form.
  // Decided 22/12/2026 (owner): a lead saved as "Đã chốt" before it became a client goes on too
  const toClient = values.careStatus === 'WON' && !detail.link
  // Decided 21/12/2026 (owner): until a step is picked by hand, the steps show the stage the new
  // interest and care result give the lead, as the API will set it; only a step picked is sent
  const picked = values.stage !== initial.stage
  const shownStage = picked ? values.stage : stageAfterChoice(lead, values)
  const stageOptions = LEAD_WORK_STAGES.includes(lead.stage) ? LEAD_WORK_STAGES : [lead.stage, ...LEAD_WORK_STAGES]
  // Decided 20/12/2026 (owner): past "Mới" only with a contact logged, so until one is, the steps ahead
  // stay shut (the API refuses them, contact_first); the interest and care result still save
  const unlogged = !lead.lastContactAt
  const lockedStages = unlogged ? stageOptions.filter((stage) => stage !== lead.stage && stage !== shownStage && stage !== 'NEW' && stage !== 'LOST') : []
  // Decided 21/12/2026 (owner): "Đã nộp HSYCBH" asks for the application number (LEAD-19), required
  // when the lead moves there without one; the policy number may come with it. Decided 22/12/2026
  // (owner): both show whenever the steps stand at "Đã nộp HSYCBH", the lead's own stage included
  const submitting = shownStage === 'SUBMITTED'
  const applicationRequired = (submitting && lead.stage !== 'SUBMITTED' && !toClient && !lead.applicationNo) || !!lead.applicationNo
  const applicationMissing = submitting && applicationRequired && !values.applicationNo.trim()
  const applicationBad = submitting && values.applicationNo.trim() !== '' && !APPLICATION_NO.test(values.applicationNo.trim())
  // A number the lead has is changed, never removed here
  const policyMissing = submitting && !!lead.policyNo && !values.policyNo.trim()
  const policyBad = submitting && values.policyNo.trim() !== '' && !POLICY_NO.test(values.policyNo.trim())
  // Decided 20/12/2026 (owner): "Chốt xịt" (or "Thất bại", which means it) needs a reason here; the API
  // keeps it but never asks, so files stay flexible
  const dropped = values.careStatus === 'DROPPED' || values.stage === 'LOST'
  const dropping = dropped && initial.careStatus !== 'DROPPED' && initial.stage !== 'LOST'
  const reasonMissing = dropping && !values.lostReason.trim()

  const save = useMutation({
    mutationFn: async () => {
      // Only what changed, so an unrelated lock cannot get in the way; the care status of a lead
      // turning into a client is set with the client, in the next step
      const body: Record<string, unknown> = {}
      for (const key of changed.filter((key) => !(toClient && key === 'careStatus') && !(key === 'lostReason' && !dropped) && !((key === 'applicationNo' || key === 'policyNo') && !submitting)))
        body[key] = values[key].trim() || null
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
      else toast.success(t('toast.leadStatusUpdated'))
      onClose()
      if (result.released) onReleased?.()
    },
  })

  return (
    <DialogForm
      onSubmit={(event) => {
        event.preventDefault()
        save.mutate()
      }}
      onCancel={onClose}
      submitLabel={t(toClient ? 'leads.convertNext' : 'common.save')}
      pending={save.isPending}
      submitDisabled={(changed.length === 0 && !toClient && t('form.nothingChanged')) || (reasonMissing && t('leads.lostReasonRequired')) || (applicationMissing && t('leads.applicationRequired')) || (policyMissing && t('leads.policyRequired')) || (applicationBad && t('errors.invalid_application_no')) || (policyBad && t('errors.invalid_policy_no'))}
      error={save.isError ? errorMessage(save.error) : undefined}
    >
      {unlogged && (
        <Notice>
          <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
            {t('leads.contactFirst')}
            {onCare && (
              <Button variant="secondary" onClick={() => onCare(lead.id)}>
                {t('leads.contactFirstAction')}
              </Button>
            )}
          </span>
        </Notice>
      )}
      {/* Decided 20/12/2026 (owner): the stage opens the form, as the steps on the lead page */}
      <Field label={t('leads.stage')}>
        <LeadStagePicker id="row-status-stage" value={shownStage} options={stageOptions} locked={lockedStages} onChange={(stage) => set({ stage })} />
      </Field>
      {/* Decided 22/12/2026 (owner): shown whenever the steps stand at "Đã nộp HSYCBH" */}
      {submitting && (
        <div className="grid gap-x-4 sm:grid-cols-2">
          <Field label={t('leads.applicationNo')} htmlFor="row-status-application" required={applicationRequired} error={applicationBad ? t('errors.invalid_application_no') : undefined} hint={t('leads.applicationHint')}>
            <Input id="row-status-application" autoFocus={picked} maxLength={20} placeholder={t('placeholder.applicationNo')} value={values.applicationNo} aria-invalid={applicationBad} onChange={(event) => set({ applicationNo: event.target.value })} />
          </Field>
          <Field label={t('leads.policyNo')} htmlFor="row-status-policy" required={!!lead.policyNo} error={policyBad ? t('errors.invalid_policy_no') : undefined}>
            <Input id="row-status-policy" inputMode="numeric" maxLength={9} placeholder={t('placeholder.policyNo')} value={values.policyNo} aria-invalid={policyBad} onChange={(event) => set({ policyNo: event.target.value })} />
          </Field>
        </div>
      )}
      {/* Decided 16/12/2026 (owner, form layout B): both are chips coloured as in the list */}
      {/* LEAD-14 dropped 20/12/2026 (owner): the agent manages the interest of their own leads */}
      <Field label={t('leads.interest')}>
        <ChoiceChips id="row-status-interest" label={t('leads.interest')} value={values.interest} options={leadChoices('interest', choicesFor(catalogue, 'interest', lead.interest))} onChange={(interest) => set({ interest })} />
      </Field>
      <Field label={t('leads.care')} hint={toClient ? t('leads.wonNext') : dropping ? t('leads.droppedNext') : undefined}>
        <ChoiceChips id="row-status-care" label={t('leads.care')} value={values.careStatus} options={leadChoices('care_status', choicesFor(catalogue, 'care_status', lead.careStatus))} onChange={(careStatus) => set({ careStatus })} />
      </Field>
      {/* Decided 20/12/2026 (owner): the reason shows only once "Chốt xịt" (or "Thất bại") is picked,
          an exception to keeping a modal's fields in place */}
      {dropped && (
        <Field label={t('leads.lostReason')} htmlFor="row-status-reason" required={dropping} error={reasonMissing && values.lostReason !== initial.lostReason ? t('leads.lostReasonRequired') : undefined}>
          <Input
            id="row-status-reason"
            autoFocus={dropping}
            maxLength={500}
            placeholder={t('placeholder.lostReason')}
            value={values.lostReason}
            aria-invalid={reasonMissing && values.lostReason !== initial.lostReason}
            onChange={(event) => set({ lostReason: event.target.value })}
          />
        </Field>
      )}
      {/* Decided 20/12/2026 (owner, way B): the day to come back is set in "Ghi nhận chăm sóc" */}
      <p className="text-caption text-ink-meta">{lead.nextActionAt ? t('leads.nextContactAt', { at: formatDateTime(lead.nextActionAt) }) : t('leads.nextContactNone')}</p>
    </DialogForm>
  )
}
