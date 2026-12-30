import { zodResolver } from '@hookform/resolvers/zod'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ContactRound, Handshake, Mail, NotebookPen, Phone, UserPen, UserRound } from 'lucide-react'
import { useState } from 'react'
import { Controller, useForm } from 'react-hook-form'
import { z } from 'zod'
import { t } from '../i18n'
import { api, errorField, errorMessage } from '../lib/api'
import { leadChoices } from '../lib/leadLabels'
import { useLeadOptions } from '../lib/leadOptions'
import { TEXT_MAX } from '../lib/noteImages'
import { keys, queries } from '../lib/queries'
import { toast } from '../lib/toast'
import { type SentImages, sendImages, usePickedImages } from '../lib/usePickedImages'
import { optionalBirthDate, optionalEmail, optionalText, phoneField, requiredText } from '../lib/validation'
import { ImageTextBox } from './ImageTextBox'
import { OptionPicker } from './OptionPicker'
import { PlaceFields } from './PlaceFields'
import { ProductPicker } from './ProductPicker'
import { ChoiceChips, DialogForm, Field, FormSection, Input, Select } from './ui'

/**
 * LEAD-3: the form that adds a lead. Opened from the lead list and, decided 18/12/2026 (owner), from
 * the quick-add button on every screen.
 */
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
  note: optionalText(TEXT_MAX.note),
  // Decided 30/12/2026 (owner): the customer described at once, text and images, as on the lead's page
  description: optionalText(TEXT_MAX.description),
  campaignId: z.string(),
  assignedAgentCode: z.string(),
  // TENANT-5: a shown product of the shared catalogue, optional
  productCode: z.string(),
  // Decided 20/12/2026 (owner): the interest, picked as on the update form; the stage stays "Mới"
  interest: z.string(),
})
type FormValues = z.infer<typeof schema>

const FIELD_ERRORS = { invalid_phone: 'phone', phone_exists: 'phone', agent_not_found: 'assignedAgentCode', campaign_not_found: 'campaignId', unknown_option: 'source', unknown_product: 'productCode', unknown_place: 'provinceCode' } as const

/** LEAD-3 */
export function LeadCreateForm({ manages, onClose, onCreated }: { manages: boolean; onClose: () => void; onCreated: (id: string) => void }) {
  const queryClient = useQueryClient()
  const catalogue = useLeadOptions()
  const facets = useQuery(queries.leadFacets())
  const assignees = useQuery({ ...queries.leadAssignees(), enabled: manages })
  const form = useForm<FormValues>({
    resolver: zodResolver(schema),
    // Errors appear when leaving a field, then update while it is being corrected
    mode: 'onTouched',
    defaultValues: { fullName: '', phone: '', source: '', email: '', provinceCode: '', addressLine: '', gender: '', dob: '', note: '', description: '', campaignId: '', assignedAgentCode: '', productCode: '', interest: '' },
  })
  const images = usePickedImages('description')
  const noteImages = usePickedImages('note')
  const total = images.blobs.length + noteImages.blobs.length
  const [sending, setSending] = useState(0)
  /** The images of one box, once the lead exists: sent, then put on its description or first note. */
  const addImages = async (leadId: string, place: 'description' | 'note', blobs: Blob[], attach: (ids: string[]) => Promise<unknown>): Promise<SentImages> => {
    const sent = await sendImages(leadId, blobs, place, () => setSending((n) => n + 1))
    if (sent.ids.length === 0) return sent
    try {
      await attach(sent.ids)
      return sent
    } catch (reason) {
      return { ids: [], failed: blobs.length, reason }
    }
  }
  const create = useMutation({
    mutationFn: async ({ email, provinceCode, addressLine, gender, dob, note, description, campaignId, assignedAgentCode, productCode, interest, ...required }: FormValues) => {
      const { id, noteId } = await api.post<{ id: string; noteId?: string }>('/leads', {
        ...required,
        email: email || undefined,
        provinceCode: provinceCode || undefined,
        addressLine: addressLine || undefined,
        gender: gender || undefined,
        dob: dob || undefined,
        note: note || undefined,
        description: description || undefined,
        campaignId: campaignId || undefined,
        assignedAgentCode: assignedAgentCode || undefined,
        productCode: productCode || undefined,
        interest: interest || undefined,
      })
      setSending(0)
      const described = await addImages(id, 'description', images.blobs, (ids) => api.patch(`/leads/${id}`, { addImageIds: ids }))
      const noted = await addImages(id, 'note', noteImages.blobs, (ids) => api.post(`/leads/${id}/notes/${noteId}/images`, { imageIds: ids }))
      return { id, failed: described.failed + noted.failed, reason: described.reason ?? noted.reason }
    },
    onSuccess: async ({ id, failed, reason }, { fullName }) => {
      await queryClient.invalidateQueries({ queryKey: keys.leads })
      // The lead is there either way; the page it opens takes the images that are missing
      if (failed > 0) toast.warning(t('toast.leadCreatedImagesFailed', { name: fullName, count: failed }), t('toast.leadCreatedImagesFailedDetail', { reason: errorMessage(reason) }))
      else toast.success(t('toast.leadCreated', { name: fullName }))
      onCreated(id)
    },
    onError: (error) => {
      const field = errorField(error, FIELD_ERRORS)
      if (field) form.setError(field, { message: errorMessage(error) })
    },
  })
  const { errors } = form.formState
  // A photo still being made smaller, or one that cannot be read, holds the save back
  const waiting = images.failed || noteImages.failed ? t('leads.descriptionImages.fixFirst') : images.busy || noteImages.busy
  const submit = form.handleSubmit((values) => {
    // A note's images need its words, as in the lead's care log
    if (noteImages.blobs.length > 0 && !values.note) form.setError('note', { message: t('leads.noteImages.needsText') }, { shouldFocus: true })
    else create.mutate(values)
  })

  return (
    <DialogForm onSubmit={submit} onCancel={onClose} submitLabel={sending > 0 ? t('leads.descriptionImages.sending', { n: sending, total }) : t('common.save')} submitDisabled={waiting} pending={create.isPending} error={create.isError && !errorField(create.error, FIELD_ERRORS) ? errorMessage(create.error) : undefined}>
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
        {/* Decided 20/12/2026 (owner): the interest chips of the update form */}
        <div className="sm:col-span-2 md:col-span-3">
          <Field label={t('leads.interest')}>
            <Controller
              control={form.control}
              name="interest"
              render={({ field }) => <ChoiceChips ref={field.ref} id="lead-interest" label={t('leads.interest')} value={field.value} clearable options={leadChoices('interest', catalogue.active('interest'))} onChange={field.onChange} onBlur={field.onBlur} />}
            />
          </Field>
        </div>
        <Field label={t('leads.source')} htmlFor="lead-source" required error={errors.source?.message}>
          {/* OPT-13: one of the GA's shown sources; only the GA director and Admin add one */}
          <Controller
            control={form.control}
            name="source"
            render={({ field, fieldState }) => (
              <OptionPicker ref={field.ref} kind="source" id="lead-source" label={t('leads.source')} placeholder={t('leads.sourcePlaceholder')} value={field.value} onChange={field.onChange} onBlur={field.onBlur} invalid={fieldState.invalid} />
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
      <FormSection title={t('leads.description')} icon={NotebookPen} grid="flex flex-col gap-2 pb-4">
        <Controller control={form.control} name="description" render={({ field }) => <ImageTextBox ref={field.ref} id="lead-description" rows={3} value={field.value} onChange={field.onChange} images={images} disabled={create.isPending} />} />
      </FormSection>
      <Field label={t('leads.initialNote')} htmlFor="lead-note" error={errors.note?.message}>
        {/* Decided 30/12/2026 (owner): the first note takes images, as a note on the lead's page does */}
        <Controller control={form.control} name="note" render={({ field }) => <ImageTextBox ref={field.ref} place="note" reminder={false} id="lead-note" rows={2} value={field.value} onChange={field.onChange} images={noteImages} invalid={!!errors.note} disabled={create.isPending} />} />
      </Field>
    </DialogForm>
  )
}
