import { zodResolver } from '@hookform/resolvers/zod'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { HeartHandshake, ImagePlus } from 'lucide-react'
import { useRef } from 'react'
import { Controller, useForm, useWatch } from 'react-hook-form'
import { z } from 'zod'
import { t, tDynamic } from '../i18n'
import { api, errorMessage } from '../lib/api'
import {
  CARE_KINDS,
  CARE_RESULTS,
  NEXT_CONTACT_CHOICES,
  careKindStatus,
  careEffectOf,
  careResultStatus,
  dayLabel,
  dueDayOf,
  needsNextContact,
  nextContactStatus,
  todayInVietnam,
} from '../lib/care'
import type { CareResult, NextContact } from '../lib/care'
import { useLeadOptions } from '../lib/leadOptions'
import { NOTE_IMAGE_TYPES } from '../lib/noteImages'
import { keys, queries } from '../lib/queries'
import { toast } from '../lib/toast'
import type { LeadStage } from '../lib/types'
import { useNoteImages } from '../lib/useNoteImages'
import { NoteImageTray } from './NoteImageTray'
import { Button, ChoiceChips, Dialog, DialogForm, Field, Input, Spinner, Textarea } from './ui'

const schema = z.object({
  kind: z.enum(CARE_KINDS, { message: t('leadCare.pickKind') }),
  result: z.enum(CARE_RESULTS, { message: t('leadCare.pickResult') }),
  next: z.string(),
  nextOn: z.string(),
  nextTime: z.string(),
  note: z.string().max(4000),
})
type Values = z.infer<typeof schema>

/**
 * Decided 17/12/2026 (owner): "Ghi nhận chăm sóc", the dialog of the owner's sample. What was done,
 * what came of it, when the agent comes back, and a note. One save writes the care log, the lead's
 * last and next contact, and the task of that day (the API does all four in one transaction).
 * `leadId` comes from the URL (`care`), so a reload reopens it.
 */
export function CareLogDialog({ leadId, onClose }: { leadId: string | null; onClose: () => void }) {
  const lead = useQuery({ ...queries.lead(leadId ?? ''), enabled: !!leadId })
  const name = lead.data?.lead.fullName ?? ''
  return (
    <Dialog size="lg" icon={HeartHandshake} title={name ? t('leadCare.titleFor', { name }) : t('leadCare.title')} description={t('leadCare.description')} open={!!leadId} onClose={onClose}>
      {lead.isPending && leadId ? <Spinner /> : lead.data && leadId ? <CareForm key={leadId} leadId={leadId} name={name} stage={lead.data.lead.stage} interest={lead.data.lead.interest} onClose={onClose} /> : null}
    </Dialog>
  )
}

function CareForm({ leadId, name, stage, interest, onClose }: { leadId: string; name: string; stage: LeadStage; interest: string | null; onClose: () => void }) {
  const catalogue = useLeadOptions()
  const queryClient = useQueryClient()
  const today = todayInVietnam()
  const images = useNoteImages(leadId)
  const picker = useRef<HTMLInputElement>(null)
  const form = useForm<Values>({
    resolver: zodResolver(schema),
    mode: 'onTouched',
    defaultValues: { kind: undefined, result: undefined, next: '', nextOn: '', nextTime: '', note: '' },
  })
  const { control, register, setValue, setError, formState } = form
  const result = (useWatch({ control, name: 'result' }) ?? '') as CareResult | ''
  const nextOn = useWatch({ control, name: 'nextOn' })
  const required = needsNextContact(result, stage)
  // Decided 20/12/2026 (owner, way B): this form records what happened; it says what the result changes
  // by itself, and the interest, care result and stage are chosen in "Cập nhật trạng thái"
  const effect = careEffectOf(result, { interest, stage })
  const effects = [
    effect.interest && t('leadCare.effectInterest', { value: catalogue.label('interest', effect.interest) }),
    effect.stage && t('leadCare.effectStage', { value: tDynamic(`stage.${effect.stage}`, effect.stage) }),
  ].filter(Boolean)
  const resultHint = effects.length ? t('leadCare.effect', { changes: effects.join(', ') }) : t('leadCare.effectNone')
  const save = useMutation({
    mutationFn: (values: Values) =>
      api.post<{ id: string; nextOn: string | null }>(`/leads/${leadId}/care`, {
        kind: values.kind,
        result: values.result,
        ...(values.nextOn && { nextOn: values.nextOn }),
        ...(values.nextOn && values.nextTime && { nextTime: values.nextTime }),
        ...(values.note.trim() && { note: values.note.trim() }),
        ...(images.ids.length > 0 && { imageIds: images.ids }),
      }),
    onSuccess: async (saved) => {
      await queryClient.invalidateQueries({ queryKey: keys.leads })
      toast.success(t('toast.leadCareSaved', { name }), saved.nextOn ? t('toast.leadCareNext', { day: dayLabel(saved.nextOn) }) : undefined)
      images.clear()
      onClose()
    },
  })
  const submit = form.handleSubmit((values) => {
    // Rule 12: the day to come back, unless the customer refused or the lead is over
    if (required && !values.nextOn) {
      setError('nextOn', { message: t('errors.care_next_required') })
      return
    }
    save.mutate(values)
  })
  return (
    <DialogForm
      onSubmit={(event) => void submit(event)}
      onCancel={onClose}
      submitLabel={t('common.save')}
      pending={save.isPending}
      submitDisabled={images.busy || images.failed}
      error={save.isError ? errorMessage(save.error) : undefined}
    >
      {/* Decided 18/12/2026 (owner): the steps sit a little apart, so each hint stays with its own step */}
      <div className="flex flex-col gap-3">
        <Field label={t('leadCare.stepKind')} htmlFor="care-kind" required error={formState.errors.kind?.message}>
          <Controller
            control={control}
            name="kind"
            render={({ field }) => (
              <ChoiceChips id="care-kind" label={t('leadCare.stepKind')} value={field.value ?? ''} onChange={field.onChange} onBlur={field.onBlur} invalid={!!formState.errors.kind} options={CARE_KINDS.map((kind) => ({ value: kind, status: careKindStatus(kind) }))} />
            )}
          />
        </Field>
        <Field label={t('leadCare.stepResult')} htmlFor="care-result" required hint={resultHint} error={formState.errors.result?.message}>
          <Controller
            control={control}
            name="result"
            render={({ field }) => (
              <ChoiceChips id="care-result" label={t('leadCare.stepResult')} value={field.value ?? ''} onChange={field.onChange} onBlur={field.onBlur} invalid={!!formState.errors.result} options={CARE_RESULTS.map((value) => ({ value, status: careResultStatus(value) }))} />
            )}
          />
        </Field>
        <Field
          label={t('leadCare.stepNext')}
          htmlFor="care-next"
          required={required}
          hint={nextOn ? t('leadCare.nextDay', { day: dayLabel(nextOn) }) : t(required ? 'leadCare.nextHint' : 'leadCare.nextOptional')}
          error={formState.errors.nextOn?.message}
        >
          <Controller
            control={control}
            name="next"
            render={({ field }) => (
              <ChoiceChips
                id="care-next"
                label={t('leadCare.stepNext')}
                value={field.value}
                clearable
                onChange={(choice) => {
                  field.onChange(choice)
                  setValue('nextOn', choice ? dueDayOf(choice as NextContact, today) : '', { shouldValidate: false })
                  form.clearErrors('nextOn')
                }}
                options={NEXT_CONTACT_CHOICES.map((choice) => ({ value: choice, status: nextContactStatus(choice) }))}
              />
            )}
          />
          <div className="mt-2 grid grid-cols-[minmax(0,3fr)_minmax(0,2fr)] gap-2 sm:max-w-sm">
            <Input
              type="date"
              aria-label={t('leadCare.nextOn')}
              min={today}
              {...register('nextOn', {
                onChange: () => {
                  setValue('next', '')
                  form.clearErrors('nextOn')
                },
              })}
            />
            <Input type="time" aria-label={t('leadCare.nextTime')} placeholder={t('placeholder.leadCareTime')} {...register('nextTime')} />
          </div>
        </Field>
        <Field label={t('leadCare.note')} htmlFor="care-note" hint={t('leadCare.noteHint')} error={formState.errors.note?.message}>
          <Textarea id="care-note" rows={3} maxLength={4000} placeholder={t('placeholder.leadCareNote')} {...register('note')} />
        </Field>
      </div>
      <NoteImageTray items={images.items} onRemove={images.remove} onRetry={images.retry} />
      {/* Decided 18/12/2026 (owner): a dashed "add photo" button, its warning beside it, as feedback does */}
      <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-caption text-ink-meta">
        <Button variant="dashed" disabled={images.full} onClick={() => picker.current?.click()}>
          <ImagePlus aria-hidden size={16} />
          {t(images.full ? 'leads.noteImages.full' : 'leadCare.addImage')}
        </Button>
        <span className="min-w-0 flex-1 basis-60">{t('leadCare.imagesHint')}</span>
        <input
          ref={picker}
          type="file"
          accept={NOTE_IMAGE_TYPES}
          multiple
          hidden
          onChange={(event) => {
            images.add([...(event.target.files ?? [])])
            event.target.value = ''
          }}
        />
      </div>
    </DialogForm>
  )
}
