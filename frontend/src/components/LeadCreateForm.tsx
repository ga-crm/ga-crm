import { zodResolver } from '@hookform/resolvers/zod'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ContactRound, Handshake, Mail, Phone, UserPen, UserRound } from 'lucide-react'
import { Controller, useForm } from 'react-hook-form'
import { z } from 'zod'
import { t } from '../i18n'
import { api, errorField, errorMessage } from '../lib/api'
import { leadChoices } from '../lib/leadLabels'
import { useLeadOptions } from '../lib/leadOptions'
import { keys, queries } from '../lib/queries'
import { toast } from '../lib/toast'
import { optionalBirthDate, optionalEmail, optionalText, phoneField, requiredText } from '../lib/validation'
import { OptionPicker } from './OptionPicker'
import { PlaceFields } from './PlaceFields'
import { ProductPicker } from './ProductPicker'
import { ChoiceChips, DialogForm, Field, FormSection, Input, Select, Textarea } from './ui'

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
  note: optionalText(4000),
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
    defaultValues: { fullName: '', phone: '', source: '', email: '', provinceCode: '', addressLine: '', gender: '', dob: '', note: '', campaignId: '', assignedAgentCode: '', productCode: '', interest: '' },
  })
  const create = useMutation({
    mutationFn: ({ email, provinceCode, addressLine, gender, dob, note, campaignId, assignedAgentCode, productCode, interest, ...required }: FormValues) =>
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
        interest: interest || undefined,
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
