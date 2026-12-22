import { zodResolver } from '@hookform/resolvers/zod'
import { ContactRound, Handshake, Mail, Phone, UserRound } from 'lucide-react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Controller, useForm } from 'react-hook-form'
import { z } from 'zod'
import { OptionPicker } from './OptionPicker'
import { PlaceFields } from './PlaceFields'
import { ProductPicker } from './ProductPicker'
import { Alert, Dialog, DialogBody, DialogForm, Field, FormSection, Input, Select, Spinner, Textarea } from './ui'
import { t } from '../i18n'
import { api, ApiError, errorField, errorMessage } from '../lib/api'
import { useLeadOptions } from '../lib/leadOptions'
import { keys, queries } from '../lib/queries'
import { toast } from '../lib/toast'
import type { LeadDetail } from '../lib/types'
import { CONTACT_HIDDEN, optionalBirthDate, optionalEmail, optionalText, phoneField, requiredText } from '../lib/validation'

const editSchema = z.object({
  fullName: requiredText(200),
  // PDP-3: someone who does not look after the lead sees its contact data masked and cannot change it
  phone: phoneField.or(z.literal(CONTACT_HIDDEN)),
  dob: optionalBirthDate,
  // Decided 26/11/2026: the province and commune after 1/7/2025, and the street address
  provinceCode: z.string(),
  wardCode: z.string(),
  addressLine: optionalText(300),
  email: optionalEmail.or(z.literal(CONTACT_HIDDEN)),
  // An older, longer value is only shown, never sent back unchanged
  source: requiredText(200),
  campaignId: z.string(),
  // TENANT-5: a shown product of the catalogue, or the one the lead already has
  productCode: z.string(),
  // Decided 03/12/2026: the lead file's "NGUỒN SĐT" and "TIẾN ĐỘ TƯ VẤN TVV"
  phoneSource: optionalText(200),
  description: optionalText(2000),
})
type EditValues = z.infer<typeof editSchema>
const EDIT_ERRORS = { invalid_phone: 'phone', phone_exists: 'phone', unknown_option: 'source', unknown_product: 'productCode', unknown_place: 'wardCode' } as const

/** The API names the list a refused value is of; only a lead manager sees the source. */
const editErrorField = (error: unknown) => (error instanceof ApiError && error.issues?.[0]?.path === 'phoneSource' ? 'phoneSource' : errorField(error, EDIT_ERRORS))

/** LEAD-8: source and campaign are shown for lead managers only. */
export function EditLeadForm({ detail, onClose }: { detail: LeadDetail; onClose: () => void }) {
  const queryClient = useQueryClient()
  const { lead, canManage } = detail
  const facets = useQuery(queries.leadFacets())
  const catalogue = useLeadOptions()
  const form = useForm<EditValues>({
    resolver: zodResolver(editSchema),
    mode: 'onTouched',
    defaultValues: {
      fullName: lead.fullName,
      phone: lead.phone,
      dob: lead.dob ?? '',
      provinceCode: lead.provinceCode ?? '',
      wardCode: lead.wardCode ?? '',
      addressLine: lead.addressLine ?? '',
      email: lead.email ?? '',
      // The field shows the GA's label; the API finds the source by label or code
      source: catalogue.label('source', lead.source),
      campaignId: lead.campaignId ?? '',
      productCode: lead.productCode ?? '',
      phoneSource: lead.phoneSource ? catalogue.label('phone_source', lead.phoneSource) : '',
      description: lead.description ?? '',
    },
  })
  const { errors, dirtyFields } = form.formState
  const sourceChanged = !!dirtyFields.source
  // PDP-3 (03/12/2026): only the lead's agent sees its contact data; for anyone else it is read only
  const hidden = { phone: lead.phone === CONTACT_HIDDEN, email: lead.email === CONTACT_HIDDEN, address: lead.addressLine === CONTACT_HIDDEN }
  const save = useMutation({
    mutationFn: ({ phone, dob, provinceCode, wardCode, addressLine, email, source, campaignId, productCode, phoneSource, description, ...rest }: EditValues) =>
      api.patch(`/leads/${lead.id}`, {
        ...rest,
        // Contact data goes back only when changed, so a masked value is never saved over the real one
        ...(dirtyFields.phone && { phone }),
        dob: dob || null,
        // Sent only when changed, so an older typed province stays until a province is chosen
        ...((dirtyFields.provinceCode || dirtyFields.wardCode) && { provinceCode: provinceCode || null, wardCode: wardCode || null }),
        ...(dirtyFields.addressLine && { addressLine: addressLine || null }),
        ...(dirtyFields.email && { email: email || null }),
        // Sent only when changed; null clears it
        ...(dirtyFields.productCode && { productCode: productCode || null }),
        ...(dirtyFields.phoneSource && { phoneSource: phoneSource || null }),
        ...(dirtyFields.description && { description: description || null }),
        // An untouched source is left out, so a lead keeps one the GA has since hidden (OPT-8)
        ...(canManage && { ...(sourceChanged && { source }), campaignId: campaignId || null }),
      }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: keys.leads })
      toast.success(t('toast.leadUpdated', { name: lead.fullName }))
      onClose()
    },
    onError: (error) => {
      const field = editErrorField(error)
      if (field) form.setError(field, { message: errorMessage(error) })
    },
  })
  return (
    <DialogForm onSubmit={form.handleSubmit((values) => save.mutate(values))} onCancel={onClose} submitLabel={t('common.save')} pending={save.isPending} error={save.isError && !editErrorField(save.error) ? errorMessage(save.error) : undefined}>
      {/* Decided 16/12/2026 (owner, form layout B): the fields in titled groups */}
      <FormSection title={t('form.section.contact')} icon={ContactRound}>
        <Field label={t('leads.fullName')} htmlFor="edit-name" required error={errors.fullName?.message}>
          <Input id="edit-name" icon={<UserRound aria-hidden />} placeholder={t('placeholder.name')} aria-invalid={!!errors.fullName} {...form.register('fullName')} />
        </Field>
        <Field label={t('leads.phone')} htmlFor="edit-phone" required error={errors.phone?.message} hint={hidden.phone ? t('leads.contactHidden') : undefined}>
          <Input id="edit-phone" icon={<Phone aria-hidden />} placeholder={t('agents.phonePlaceholder')} readOnly={hidden.phone} aria-invalid={!!errors.phone} {...form.register('phone')} />
        </Field>
        <Field label={t('leads.email')} htmlFor="edit-email" error={errors.email?.message} hint={hidden.email ? t('leads.contactHidden') : undefined}>
          <Input id="edit-email" icon={<Mail aria-hidden />} type={hidden.email ? 'text' : 'email'} placeholder={t('placeholder.email')} readOnly={hidden.email} aria-invalid={!!errors.email} {...form.register('email')} />
        </Field>
        <Field label={t('leads.dob')} htmlFor="edit-dob" error={errors.dob?.message}>
          <Input id="edit-dob" type="date" min="1900-01-01" aria-invalid={!!errors.dob} {...form.register('dob')} />
        </Field>
        <PlaceFields control={form.control} setValue={form.setValue} errors={errors} idPrefix="edit" addressHidden={hidden.address} />
      </FormSection>
      <FormSection title={t('form.section.interest')} icon={Handshake}>
        <Field label={t('leads.productInterest')} htmlFor="edit-product" error={errors.productCode?.message}>
          <Controller
            control={form.control}
            name="productCode"
            render={({ field, fieldState }) => (
              <ProductPicker
                ref={field.ref}
                id="edit-product"
                label={t('leads.productInterest')}
                emptyLabel={t('leads.noProduct')}
                value={field.value}
                onChange={field.onChange}
                onBlur={field.onBlur}
                invalid={fieldState.invalid}
                kept={lead.productCode ? { code: lead.productCode, name: lead.productName ?? lead.productCode } : null}
              />
            )}
          />
        </Field>
        <Field label={t('leads.file.phoneSource')} htmlFor="edit-phone-source" error={errors.phoneSource?.message}>
          <Controller
            control={form.control}
            name="phoneSource"
            render={({ field, fieldState }) => (
              <OptionPicker ref={field.ref} kind="phone_source" id="edit-phone-source" label={t('leads.file.phoneSource')} placeholder={t('placeholder.phoneSource')} emptyLabel={t('leads.noPhoneSource')} value={field.value ?? ''} onChange={(next) => field.onChange(next)} onBlur={field.onBlur} invalid={fieldState.invalid} />
            )}
          />
        </Field>
        {canManage && (
          <>
            <Field label={t('leads.source')} htmlFor="edit-source" required error={errors.source?.message}>
              <Controller
                control={form.control}
                name="source"
                render={({ field, fieldState }) => (
                  <OptionPicker ref={field.ref} kind="source" id="edit-source" label={t('leads.source')} placeholder={t('leads.sourcePlaceholder')} value={field.value} onChange={(next) => field.onChange(next)} onBlur={field.onBlur} invalid={fieldState.invalid} />
                )}
              />
            </Field>
            <Field label={t('leads.campaign')} htmlFor="edit-campaign">
              <Select id="edit-campaign" {...form.register('campaignId')}>
                <option value="">{t('leads.noCampaign')}</option>
                {facets.data?.campaigns.map((campaign) => (
                  <option key={campaign.id} value={campaign.id}>
                    {campaign.name}
                  </option>
                ))}
              </Select>
            </Field>
          </>
        )}
      </FormSection>
      <Field label={t('leads.description')} htmlFor="edit-description" error={errors.description?.message}>
        <Textarea id="edit-description" rows={4} maxLength={2000} placeholder={t('placeholder.leadDescription')} aria-invalid={!!errors.description} {...form.register('description')} />
      </Field>
    </DialogForm>
  )
}

/**
 * Decided 10/12/2026 (owner): the lead list's "Sửa thông tin lead", the detail page's form over the
 * list, without leaving it. The lead in the URL reopens it after a reload; who may not work the lead
 * is told so instead of the form (the API checks it again).
 */
export function LeadEditDialog({ leadId, onClose }: { leadId: string | null; onClose: () => void }) {
  const lead = useQuery({ ...queries.lead(leadId ?? ''), enabled: !!leadId })
  const detail = leadId ? lead.data : undefined
  // The id is no longer a lead this user can open: nothing to edit
  const gone = lead.isError && lead.error instanceof ApiError && lead.error.status === 404
  return (
    <Dialog size="xl" title={t('leads.editTitle')} open={!!leadId && !gone} onClose={onClose}>
      {detail?.canWork ? (
        <EditLeadForm key={detail.lead.updatedAt} detail={detail} onClose={onClose} />
      ) : (
        <DialogBody className="pb-4">
          {lead.isError ? <Alert>{errorMessage(lead.error)}</Alert> : detail ? <Alert>{t('errors.forbidden')}</Alert> : <Spinner />}
        </DialogBody>
      )}
    </Dialog>
  )
}
