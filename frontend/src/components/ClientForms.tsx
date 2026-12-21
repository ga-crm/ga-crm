import { zodResolver } from '@hookform/resolvers/zod'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ContactRound, FileText, Mail, MapPin, Phone, Plus, Trash2, UserPen, UserRound } from 'lucide-react'
import { Controller, useFieldArray, useForm, useWatch } from 'react-hook-form'
import type { Control, FieldErrors, UseFormRegister } from 'react-hook-form'
import { z } from 'zod'
import { runsGa } from '../auth/access'
import { useMe } from '../auth/useMe'
import { t } from '../i18n'
import { api, ApiError, errorMessage } from '../lib/api'
import { keys, queries } from '../lib/queries'
import { toast } from '../lib/toast'
import { CLIENT_TIERS, CONVERT_POLICY_STATUSES, GENDERS, MARITAL_STATUSES, PREMIUM_FREQUENCIES, PRODUCT_ROLES } from '../lib/types'
import type { ClientDetail, ClientPolicy, LeadDetail, PolicyRole } from '../lib/types'
import { APPLICATION_NO } from '../lib/leadStages'
import { optionalBirthDate, optionalDate, optionalEmail, optionalText, requiredText } from '../lib/validation'
import { ProductPicker } from './ProductPicker'
import { Button, ChoiceChips, DialogForm, Field, FormSection, IconButton, Input, Select, Textarea, WIDE_FORM_GRID } from './ui'
import { tierStatus } from '../lib/tiers'
import { policyStatus } from '../lib/statusCell'
import { pickerLabel, pickerRows } from '../lib/agentTree'
import { ProvinceNamePicker } from './PlacePicker'

const money = z.string().trim().regex(/^\d*$/, t('validation.money'))
// POL-2: exactly 9 digits, kept as a string so leading zeros stay
const policyNo = z.string().trim().regex(/^\d{9}$/, t('errors.invalid_policy_no'))
// MAN-2 (decided 07/12/2026): the Success "Mã Khách Hàng", 10 digits kept as text; required on
// create, and never removed once a client has one
const successCode = z.string().trim().regex(/^(\d{10})?$/, t('errors.invalid_client_code'))
const requiredSuccessCode = z.string().trim().min(1, t('validation.required')).regex(/^\d{10}$/, t('errors.invalid_client_code'))
const POLICY_ROLES = ['PO', 'LI', 'BEN'] as const satisfies readonly PolicyRole[]
const yesNoUnknown = z.enum(['', 'yes', 'no'])

const productSchema = z.object({
  insuredName: optionalText(200),
  insuredDob: optionalBirthDate,
  insuredGender: z.string(),
  // TENANT-5: a product of the shared catalogue, by its code
  productCode: z.string().min(1, t('validation.required')),
  sumAssuredVnd: money,
  termYears: z.string().trim().regex(/^(\d{1,2}|1[01]\d|120)?$/, t('validation.termYears')),
  status: optionalText(100),
  annualPremiumVnd: money,
  productRole: z.string(),
  startDate: optionalDate,
})

// POL-2 [25/11/2026]: every field but the number may come later, or from Success
const policySchema = z.object({
  policyNo: z.string().trim(),
  status: optionalText(100),
  effectiveDate: optionalDate,
  maturityDate: optionalDate,
  premiumFrequency: z.string(),
  basePremiumVnd: money,
  premiumDueDate: optionalDate,
  plannedPremiumVnd: money,
  unpaidPremiumVnd: money,
  aplDebtVnd: money,
  hasBeneficiary: yesNoUnknown,
  contactAddress: optionalText(300),
  sumAssuredVnd: money,
  graceEndDate: optionalDate,
  advancePremiumVnd: money,
  totalPaidPremiumVnd: money,
  basicPremiumVnd: money,
  topUpPremiumVnd: money,
  insuredName: optionalText(200),
  products: z.array(productSchema).max(20),
})
type PolicyValues = z.infer<typeof policySchema>

const clientSchema = z.object({
  name: requiredText(200),
  successCode,
  phone: optionalText(30),
  // Decided 03/12/2026: the client file's contact data and care note
  email: optionalEmail,
  homePhone: optionalText(30),
  address: optionalText(500),
  careInfo: optionalText(4000),
  // Decided 07/12/2026: the client file's "Tỉnh/ Thành Phố", "Sử dụng D-Connect" and eKYC time
  province: optionalText(100),
  usesDconnect: yesNoUnknown,
  ekycRegisteredAt: z.string(),
  tier: z.string(),
  dob: optionalBirthDate,
  gender: z.string(),
  maritalStatus: z.string(),
  loyaltyPoints: money,
  ekycRegistered: yesNoUnknown,
  idUpdated: yesNoUnknown,
})
type ClientValues = z.infer<typeof clientSchema>

// MAN-1 [25/11/2026]: a client is added on a policy, by its number and the role they hold there
const createSchema = clientSchema
  .extend({
    policyNo,
    // Decided 22/12/2026 (owner): the application number of a lead won, required in the convert form
    applicationNo: z.string().trim(),
    role: z.string().min(1, t('validation.required')),
    agentCode: z.string(),
    // Decided 07/12/2026: the policy columns of the client file, entered with the client
    policyInsured: optionalText(200),
    policyStatus: optionalText(100),
    policyEffective: optionalDate,
    policyMaturity: optionalDate,
    policyFrequency: z.string(),
    policyPlanned: money,
    policyBase: money,
    policyUnpaid: money,
    policyApl: money,
    policyBeneficiary: yesNoUnknown,
  })
  // Decided 07/12/2026: the client code identifies the client; the policy holder must have one
  .superRefine((values, ctx) => {
    if (values.role === 'PO' && !values.successCode.trim()) ctx.addIssue({ code: 'custom', path: ['successCode'], message: t('validation.required') })
  })
type CreateValues = z.infer<typeof createSchema>

/** Decided 21/12/2026 (owner): a lead won names its policy's status, one of two. */
const convertSchema = createSchema.superRefine((values, ctx) => {
  if (!values.applicationNo) ctx.addIssue({ code: 'custom', path: ['applicationNo'], message: t('validation.required') })
  else if (!APPLICATION_NO.test(values.applicationNo)) ctx.addIssue({ code: 'custom', path: ['applicationNo'], message: t('errors.invalid_application_no') })
  if (!(CONVERT_POLICY_STATUSES as readonly string[]).includes(values.policyStatus ?? ''))
    ctx.addIssue({ code: 'custom', path: ['policyStatus'], message: t('validation.required') })
})

const emptyProduct = (): PolicyValues['products'][number] => ({
  insuredName: '',
  insuredDob: '',
  insuredGender: '',
  productCode: '',
  sumAssuredVnd: '',
  termYears: '',
  status: '',
  annualPremiumVnd: '',
  productRole: '',
  startDate: '',
})
const emptyPolicy = (): PolicyValues => ({
  policyNo: '',
  status: '',
  effectiveDate: '',
  maturityDate: '',
  premiumFrequency: '',
  basePremiumVnd: '',
  premiumDueDate: '',
  plannedPremiumVnd: '',
  unpaidPremiumVnd: '',
  aplDebtVnd: '',
  hasBeneficiary: '',
  contactAddress: '',
  sumAssuredVnd: '',
  graceEndDate: '',
  advancePremiumVnd: '',
  totalPaidPremiumVnd: '',
  basicPremiumVnd: '',
  topUpPremiumVnd: '',
  insuredName: '',
  products: [],
})
const emptyClient = (): ClientValues => ({
  name: '',
  successCode: '',
  phone: '',
  email: '',
  homePhone: '',
  address: '',
  careInfo: '',
  province: '',
  usesDconnect: '',
  ekycRegisteredAt: '',
  tier: '',
  dob: '',
  gender: '',
  maritalStatus: '',
  loyaltyPoints: '',
  ekycRegistered: '',
  idUpdated: '',
})

const num = (value: string) => (value === '' ? undefined : Number(value))
const bool = (value: string) => (value === '' ? undefined : value === 'yes')
const text = (value: string) => value.trim() || undefined
/** A moment as `<input type="datetime-local">` takes it, in Vietnam time (DATA-2). */
const localMoment = (value: string | null) => {
  if (!value) return ''
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date(value)).map((part) => [part.type, part.value]))
  return `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}`
}
/** Back from the input, read as Vietnam time. */
const moment = (value: string) => (value ? new Date(`${value}:00+07:00`).toISOString() : undefined)
const choice = (value: boolean | null) => (value === null ? '' : value ? 'yes' : 'no')

/** POL-2 + PRD-1: the body the API takes for a policy; a blank field is left out. */
function policyBody(values: PolicyValues) {
  return {
    status: text(values.status),
    effectiveDate: text(values.effectiveDate),
    maturityDate: text(values.maturityDate),
    premiumFrequency: text(values.premiumFrequency),
    basePremiumVnd: num(values.basePremiumVnd),
    premiumDueDate: text(values.premiumDueDate),
    plannedPremiumVnd: num(values.plannedPremiumVnd),
    unpaidPremiumVnd: num(values.unpaidPremiumVnd),
    aplDebtVnd: num(values.aplDebtVnd),
    hasBeneficiary: bool(values.hasBeneficiary),
    // A blank address keeps the stored one, which the form never receives
    contactAddress: text(values.contactAddress),
    sumAssuredVnd: num(values.sumAssuredVnd),
    graceEndDate: text(values.graceEndDate),
    advancePremiumVnd: num(values.advancePremiumVnd),
    totalPaidPremiumVnd: num(values.totalPaidPremiumVnd),
    basicPremiumVnd: num(values.basicPremiumVnd),
    topUpPremiumVnd: num(values.topUpPremiumVnd),
    insuredName: text(values.insuredName),
    products: values.products.map((line) => ({
      insuredName: text(line.insuredName),
      insuredDob: text(line.insuredDob),
      insuredGender: text(line.insuredGender),
      productCode: line.productCode,
      sumAssuredVnd: num(line.sumAssuredVnd),
      termYears: num(line.termYears),
      status: text(line.status),
      annualPremiumVnd: num(line.annualPremiumVnd),
      productRole: text(line.productRole),
      startDate: text(line.startDate),
    })),
  }
}

/** Decided 16/12/2026 (owner, form layout B): yes in green, no in grey; pressing the picked one again leaves it unknown. */
function YesNoChips({ control, name, id, label }: { control: Control<never>; name: string; id: string; label: string }) {
  return (
    <Controller
      control={control}
      name={name as never}
      render={({ field }) => (
        <ChoiceChips
          ref={field.ref}
          id={id}
          label={label}
          clearable
          value={field.value ?? ''}
          onChange={field.onChange}
          onBlur={field.onBlur}
          options={[
            { value: 'yes', status: { tone: 'ok', label: t('common.yes') } },
            { value: 'no', status: { tone: 'gray', label: t('common.no'), icon: null } },
          ]}
        />
      )}
    />
  )
}

/** MAN-2: the client fields, in the order of section 16.6. */
/** A stored gender the form does not offer, such as free text from an old Success file. */
const oddGender = (value: string | null | undefined): string | null => (value && !(GENDERS as readonly string[]).includes(value) ? value : null)

/** PDP-3: fields only the client's own agent reads; the care note too since 06/12/2026. */
const CONTACT_FIELDS = ['phone', 'email', 'homePhone', 'address', 'careInfo'] as const
/** How the API writes contact data the viewer may not see (PDP-3). */
const MASKED = '**********'

/** MAN-2 (decided 07/12/2026): "Mã khách hàng", the Success client code. */
function SuccessCodeField({ register, error, id, required }: { register: UseFormRegister<ClientValues>; error?: string; id: string; required: boolean }) {
  return (
    <Field label={t('clients.successCode')} htmlFor={id} required={required} error={error} hint={t('clients.successCodeHint')}>
      <Input id={id} inputMode="numeric" maxLength={10} placeholder={t('placeholder.successCode')} aria-invalid={!!error} {...register('successCode')} />
    </Field>
  )
}

function ClientFields({ register, control, errors, prefix = 'client', storedGender, masked = [], codeRequired }: { register: UseFormRegister<ClientValues>; control: Control<ClientValues>; errors: FieldErrors<ClientValues>; prefix?: string; storedGender?: string | null; /** Contact fields shown masked: read only (PDP-3). */ masked?: readonly (typeof CONTACT_FIELDS)[number][]; /** Shows "Mã khách hàng" here (edit); the create form puts it beside the policy. */ codeRequired?: boolean }) {
  const extraGender = oddGender(storedGender)
  return (
    <>
      <FormSection title={t('clients.sectionPerson')} icon={UserRound}>
        {codeRequired !== undefined && <SuccessCodeField register={register} error={errors.successCode?.message} id={`${prefix}-success-code`} required={codeRequired} />}
        <Field label={t('clients.name')} htmlFor={`${prefix}-name`} required error={errors.name?.message}>
          <Input id={`${prefix}-name`} icon={<UserRound aria-hidden />} placeholder={t('placeholder.name')} aria-invalid={!!errors.name} {...register('name')} />
        </Field>
        <Field label={t('clients.dob')} htmlFor={`${prefix}-dob`} error={errors.dob?.message}>
          <Input id={`${prefix}-dob`} type="date" aria-invalid={!!errors.dob} {...register('dob')} />
        </Field>
        <Field label={t('clients.gender')}>
          <Controller
            control={control}
            name="gender"
            render={({ field }) => (
              <ChoiceChips
                ref={field.ref}
                id={`${prefix}-gender`}
                label={t('clients.gender')}
                clearable
                value={field.value ?? ''}
                onChange={field.onChange}
                onBlur={field.onBlur}
                // A stored value the form does not offer shows as it is, so the field does not pretend it is blank
                options={[...GENDERS, ...(extraGender ? [extraGender] : [])].map((value) => ({ value, status: { tone: 'blue', label: value, icon: null } }))}
              />
            )}
          />
        </Field>
        <Field label={t('clients.province')} htmlFor={`${prefix}-province`} error={errors.province?.message}>
          {/* Decided 07/12/2026: the 34 provinces of the geo API, kept by their official name */}
          <Controller
            control={control}
            name="province"
            render={({ field }) => (
              <ProvinceNamePicker id={`${prefix}-province`} label={t('clients.province')} value={field.value} onChange={field.onChange} onBlur={field.onBlur} ref={field.ref} invalid={!!errors.province} emptyLabel={t('clients.none')} />
            )}
          />
        </Field>
        <div className="sm:col-span-2">
          <Field label={t('clients.tier')}>
            {/* Decided 16/12/2026 (owner, form layout B): the tiers in their colours, as in the list */}
            <Controller
              control={control}
              name="tier"
              render={({ field }) => (
                <ChoiceChips ref={field.ref} id={`${prefix}-tier`} label={t('clients.tier')} clearable value={field.value ?? ''} onChange={field.onChange} onBlur={field.onBlur} options={CLIENT_TIERS.map((value) => ({ value, status: tierStatus(value) }))} />
              )}
            />
          </Field>
        </div>
        <Field label={t('clients.marital')} htmlFor={`${prefix}-marital`}>
          <Select id={`${prefix}-marital`} {...register('maritalStatus')}>
            <option value="">{t('clients.none')}</option>
            {MARITAL_STATUSES.map((value) => (
              <option key={value}>{value}</option>
            ))}
          </Select>
        </Field>
        <Field label={t('clients.dconnect')} htmlFor={`${prefix}-dconnect`}>
          <YesNoChips control={control as never} name="usesDconnect" id={`${prefix}-dconnect`} label={t('clients.dconnect')} />
        </Field>
        <Field label={t('clients.ekyc')} htmlFor={`${prefix}-ekyc`}>
          <YesNoChips control={control as never} name="ekycRegistered" id={`${prefix}-ekyc`} label={t('clients.ekyc')} />
        </Field>
        <Field label={t('clients.ekycAt')} htmlFor={`${prefix}-ekyc-at`}>
          <Input id={`${prefix}-ekyc-at`} type="datetime-local" {...register('ekycRegisteredAt')} />
        </Field>
        {SHOW_SUCCESS_FLAGS && (
          <Field label={t('clients.loyalty')} htmlFor={`${prefix}-loyalty`} error={errors.loyaltyPoints?.message}>
            <Input id={`${prefix}-loyalty`} inputMode="numeric" placeholder="0" aria-invalid={!!errors.loyaltyPoints} {...register('loyaltyPoints')} />
          </Field>
        )}
        {/* PDP-1: only whether it was updated */}
        {SHOW_SUCCESS_FLAGS && (
          <Field label={t('clients.idUpdated')} htmlFor={`${prefix}-id`} hint={t('clients.idUpdatedHint')}>
            <YesNoChips control={control as never} name="idUpdated" id={`${prefix}-id`} label={t('clients.idUpdated')} />
          </Field>
        )}
      </FormSection>
      <FormSection title={t('clients.sectionContact')} icon={ContactRound}>
        <Field label={t('clients.phone')} htmlFor={`${prefix}-phone`} error={errors.phone?.message} hint={masked.includes('phone') ? t('clients.contactHidden') : t('clients.phoneKept')}>
          <Input id={`${prefix}-phone`} icon={<Phone aria-hidden />} placeholder={t('agents.phonePlaceholder')} inputMode="tel" readOnly={masked.includes('phone')} aria-invalid={!!errors.phone} {...register('phone')} />
        </Field>
        <Field label={t('clients.email')} htmlFor={`${prefix}-email`} error={errors.email?.message} hint={masked.includes('email') ? t('clients.contactHidden') : undefined}>
          <Input id={`${prefix}-email`} icon={<Mail aria-hidden />} type={masked.includes('email') ? 'text' : 'email'} placeholder={t('placeholder.email')} readOnly={masked.includes('email')} aria-invalid={!!errors.email} {...register('email')} />
        </Field>
        <Field label={t('clients.homePhone')} htmlFor={`${prefix}-home-phone`} error={errors.homePhone?.message} hint={masked.includes('homePhone') ? t('clients.contactHidden') : undefined}>
          <Input id={`${prefix}-home-phone`} icon={<Phone aria-hidden />} placeholder={t('placeholder.homePhone')} inputMode="tel" readOnly={masked.includes('homePhone')} aria-invalid={!!errors.homePhone} {...register('homePhone')} />
        </Field>
        <div className="sm:col-span-2 md:col-span-3">
          <Field label={t('clients.address')} htmlFor={`${prefix}-address`} error={errors.address?.message} hint={masked.includes('address') ? t('clients.contactHidden') : undefined}>
            <Input id={`${prefix}-address`} icon={<MapPin aria-hidden />} placeholder={t('placeholder.address')} readOnly={masked.includes('address')} aria-invalid={!!errors.address} {...register('address')} />
          </Field>
        </div>
        <div className="sm:col-span-2 md:col-span-3">
          <Field label={t('clients.careInfo')} htmlFor={`${prefix}-care-info`} error={errors.careInfo?.message} hint={masked.includes('careInfo') ? t('clients.contactHidden') : t('clients.careInfoHint')}>
            <Textarea id={`${prefix}-care-info`} rows={3} maxLength={4000} placeholder={t('placeholder.careInfo')} readOnly={masked.includes('careInfo')} aria-invalid={!!errors.careInfo} {...register('careInfo')} />
          </Field>
        </div>
      </FormSection>
    </>
  )
}

/**
 * POL-2 + PRD-1: one policy and its product lines. `name` is where the policy sits in the form (`` at
 * the root). `kept` names the products the policy already carries, so a line keeps one the catalogue
 * now hides or lacks (TENANT-5).
 */
function PolicyFields({ control, register, errors, name, showNumber, editableLines = true, kept, addressKept = false }: { control: Control<never>; register: UseFormRegister<never>; errors?: FieldErrors<PolicyValues>; name: string; showNumber: boolean; editableLines?: boolean; kept?: ReadonlyMap<string, string>; addressKept?: boolean }) {
  const path = (field: string) => (name ? `${name}.${field}` : field) as never
  const reg = (field: string) => (register as unknown as UseFormRegister<Record<string, string>>)(path(field) as string)
  const lines = useFieldArray({ control, name: path('products') as never })
  const id = (field: string) => `${name || 'policy'}-${field}`.replace(/\./g, '-')
  const err = (field: keyof PolicyValues) => (errors?.[field] as { message?: string } | undefined)?.message
  return (
    <>
      <div className={WIDE_FORM_GRID}>
        {showNumber && (
          <Field label={t('clients.policyNoLabel')} htmlFor={id('no')} required error={err('policyNo')}>
            <Input id={id('no')} inputMode="numeric" placeholder={t('placeholder.policyNo')} aria-invalid={!!err('policyNo')} {...reg('policyNo')} />
          </Field>
        )}
        <Field label={t('clients.policyStatus')} htmlFor={id('status')} error={err('status')}>
          <Input id={id('status')} placeholder={t('placeholder.policyStatus')} {...reg('status')} />
        </Field>
        <Field label={t('clients.frequency')} htmlFor={id('frequency')}>
          <Select id={id('frequency')} {...reg('premiumFrequency')}>
            <option value="">{t('clients.none')}</option>
            {PREMIUM_FREQUENCIES.map((value) => (
              <option key={value}>{value}</option>
            ))}
          </Select>
        </Field>
        <Field label={t('clients.effective')} htmlFor={id('effective')} error={err('effectiveDate')}>
          <Input id={id('effective')} type="date" {...reg('effectiveDate')} />
        </Field>
        <Field label={t('clients.maturity')} htmlFor={id('maturity')} error={err('maturityDate')}>
          <Input id={id('maturity')} type="date" {...reg('maturityDate')} />
        </Field>
        <Field label={t('clients.dueDate')} htmlFor={id('due')} error={err('premiumDueDate')}>
          <Input id={id('due')} type="date" {...reg('premiumDueDate')} />
        </Field>
        <Field label={t('clients.premium')} htmlFor={id('premium')} error={err('basePremiumVnd')}>
          <Input id={id('premium')} inputMode="numeric" placeholder={t('placeholder.money')} {...reg('basePremiumVnd')} />
        </Field>
        <Field label={t('clients.plannedPremium')} htmlFor={id('planned')} error={err('plannedPremiumVnd')}>
          <Input id={id('planned')} inputMode="numeric" placeholder={t('placeholder.money')} {...reg('plannedPremiumVnd')} />
        </Field>
        <Field label={t('clients.unpaid')} htmlFor={id('unpaid')} error={err('unpaidPremiumVnd')}>
          <Input id={id('unpaid')} inputMode="numeric" placeholder={t('placeholder.money')} {...reg('unpaidPremiumVnd')} />
        </Field>
        <Field label={t('clients.apl')} htmlFor={id('apl')} error={err('aplDebtVnd')}>
          <Input id={id('apl')} inputMode="numeric" placeholder={t('placeholder.money')} {...reg('aplDebtVnd')} />
        </Field>
        <Field label={t('clients.beneficiary')} htmlFor={id('beneficiary')}>
          <YesNoChips control={control} name={path('hasBeneficiary')} id={id('beneficiary')} label={t('clients.beneficiary')} />
        </Field>
        <Field label={t('clients.graceEnd')} htmlFor={id('grace')} error={err('graceEndDate')}>
          <Input id={id('grace')} type="date" {...reg('graceEndDate')} />
        </Field>
        <Field label={t('clients.sumAssuredPolicy')} htmlFor={id('sum')} hint={t('clients.sumAssuredHint')} error={err('sumAssuredVnd')}>
          <Input id={id('sum')} inputMode="numeric" placeholder={t('placeholder.money')} {...reg('sumAssuredVnd')} />
        </Field>
        <Field label={t('clients.advancePremium')} htmlFor={id('advance')} error={err('advancePremiumVnd')}>
          <Input id={id('advance')} inputMode="numeric" placeholder={t('placeholder.money')} {...reg('advancePremiumVnd')} />
        </Field>
        <Field label={t('clients.totalPaid')} htmlFor={id('paid')} error={err('totalPaidPremiumVnd')}>
          <Input id={id('paid')} inputMode="numeric" placeholder={t('placeholder.money')} {...reg('totalPaidPremiumVnd')} />
        </Field>
        <Field label={t('clients.basicPremium')} htmlFor={id('basic')} error={err('basicPremiumVnd')}>
          <Input id={id('basic')} inputMode="numeric" placeholder={t('placeholder.money')} {...reg('basicPremiumVnd')} />
        </Field>
        <Field label={t('clients.topUp')} htmlFor={id('topup')} error={err('topUpPremiumVnd')}>
          <Input id={id('topup')} inputMode="numeric" placeholder={t('placeholder.money')} {...reg('topUpPremiumVnd')} />
        </Field>
        <Field label={t('clients.contactAddress')} htmlFor={id('address')} error={err('contactAddress')}>
          <Input id={id('address')} autoComplete="off" placeholder={t(addressKept ? 'placeholder.addressKept' : 'placeholder.contactAddress')} {...reg('contactAddress')} />
        </Field>
        <Field label={t('clients.insuredName')} htmlFor={id('insured')} hint={t('clients.insuredHint')} error={err('insuredName')}>
          <Input id={id('insured')} placeholder={t('placeholder.insuredSame')} {...reg('insuredName')} />
        </Field>
      </div>
      <h4 className="mt-2 mb-1 text-caption font-medium text-ink">{t('clients.products')}</h4>
      <p className="mb-2 text-caption text-ink-meta">{editableLines ? t('clients.productsHint') : t('clients.productsFromSuccess')}</p>
      {editableLines && (
        <>
          {lines.fields.map((field, index) => {
            const line = (key: string) => `products.${index}.${key}`
            const lineErrors = errors?.products?.[index]
            return (
              <div key={field.id} className="mb-2 grid items-start gap-x-2 rounded-md bg-chrome p-3 sm:grid-cols-2 lg:grid-cols-5">
                {/* PRD-2 + TENANT-5: chosen from the shared product catalogue, never typed */}
                <div className="sm:col-span-2 lg:col-span-5">
                  <Field label={t('clients.product')} htmlFor={id(line('product'))} required error={lineErrors?.productCode?.message}>
                    <Controller
                      control={control}
                      name={path(line('productCode'))}
                      render={({ field: product, fieldState }) => (
                        <ProductPicker
                          ref={product.ref}
                          id={id(line('product'))}
                          label={t('clients.product')}
                          value={(product.value as string | undefined) ?? ''}
                          onChange={product.onChange}
                          onBlur={product.onBlur}
                          invalid={fieldState.invalid}
                          kept={kept?.has(product.value) ? { code: product.value, name: kept.get(product.value) ?? product.value } : null}
                        />
                      )}
                    />
                  </Field>
                </div>
                <Field label={t('clients.productInsured')} htmlFor={id(`${line('name')}`)}>
                  <Input id={id(`${line('name')}`)} placeholder={t('placeholder.insuredSame')} {...reg(line('insuredName'))} />
                </Field>
                <Field label={t('clients.dob')} htmlFor={id(line('dob'))} error={lineErrors?.insuredDob?.message}>
                  <Input id={id(line('dob'))} type="date" {...reg(line('insuredDob'))} />
                </Field>
                <Field label={t('clients.gender')} htmlFor={id(line('gender'))}>
                  <Select id={id(line('gender'))} {...reg(line('insuredGender'))}>
                    <option value="">{t('clients.none')}</option>
                    {GENDERS.map((value) => (
                      <option key={value}>{value}</option>
                    ))}
                  </Select>
                </Field>
                <Field label={t('clients.sumAssured')} htmlFor={id(line('sum'))} error={lineErrors?.sumAssuredVnd?.message}>
                  <Input id={id(line('sum'))} inputMode="numeric" placeholder={t('placeholder.money')} {...reg(line('sumAssuredVnd'))} />
                </Field>
                <Field label={t('clients.termYears')} htmlFor={id(line('term'))} error={lineErrors?.termYears?.message}>
                  <Input id={id(line('term'))} inputMode="numeric" placeholder={t('placeholder.termYears')} {...reg(line('termYears'))} />
                </Field>
                <Field label={t('clients.productStatus')} htmlFor={id(line('status'))}>
                  <Input id={id(line('status'))} placeholder={t('placeholder.policyStatus')} {...reg(line('status'))} />
                </Field>
                <Field label={t('clients.annualPremium')} htmlFor={id(line('premium'))} error={lineErrors?.annualPremiumVnd?.message}>
                  <Input id={id(line('premium'))} inputMode="numeric" placeholder={t('placeholder.money')} {...reg(line('annualPremiumVnd'))} />
                </Field>
                <Field label={t('clients.productRole')} htmlFor={id(line('role'))}>
                  <Select id={id(line('role'))} {...reg(line('productRole'))}>
                    <option value="">{t('clients.roleFromCatalogue')}</option>
                    {PRODUCT_ROLES.map((value) => (
                      <option key={value}>{value}</option>
                    ))}
                  </Select>
                </Field>
                <Field label={t('clients.startDate')} htmlFor={id(line('start'))}>
                  <div className="flex gap-2">
                    <Input id={id(line('start'))} type="date" {...reg(line('startDate'))} />
                    <IconButton label={t('clients.removeLine')} onClick={() => lines.remove(index)}>
                      <Trash2 size={16} aria-hidden />
                    </IconButton>
                  </div>
                </Field>
              </div>
            )
          })}
          <Button variant="secondary" disabled={lines.fields.length >= 20} onClick={() => lines.append(emptyProduct() as never)}>
            <Plus size={16} aria-hidden />
            {t('clients.addLine')}
          </Button>
        </>
      )}
    </>
  )
}

/** Places API errors that name a field (issues paths, or known codes) on that field. */
function placeError(error: unknown, setError: (name: never, value: { message: string }) => void, codes: Record<string, string>, prefix = ''): boolean {
  if (!(error instanceof ApiError)) return false
  const message = errorMessage(error)
  if (error.issues?.length) {
    for (const issue of error.issues) setError(`${prefix}${issue.path}` as never, { message })
    return true
  }
  const field = codes[error.code]
  if (field) setError(field as never, { message })
  return !!field
}

// MAN-1: API errors shown on the field they are about
const CLIENT_ERRORS = {
  invalid_application_no: 'applicationNo',
  invalid_policy_no: 'policyNo',
  policy_not_yours: 'policyNo',
  policy_exists: 'policyNo',
  holder_exists: 'role',
  person_on_policy: 'name',
  invalid_phone: 'phone',
  invalid_client_code: 'successCode',
  client_code_exists: 'successCode',
  agent_required: 'agentCode',
  agent_not_found: 'agentCode',
}

/**
 * Decided 07/12/2026: the policy columns of the client file typed with the client; left out when
 * none is filled. A new number starts its policy with them; a stored one takes only what it lacks.
 */
function policyDetails(values: CreateValues) {
  const details = {
    insuredName: text(values.policyInsured),
    status: text(values.policyStatus),
    effectiveDate: text(values.policyEffective),
    maturityDate: text(values.policyMaturity),
    premiumFrequency: text(values.policyFrequency),
    plannedPremiumVnd: num(values.policyPlanned),
    basePremiumVnd: num(values.policyBase),
    unpaidPremiumVnd: num(values.policyUnpaid),
    aplDebtVnd: num(values.policyApl),
    hasBeneficiary: bool(values.policyBeneficiary),
  }
  return Object.values(details).some((value) => value !== undefined) ? details : undefined
}

/** Decided 10/12/2026: what the client form takes from the lead it turns into a client. */
function leadValues(lead: LeadDetail['lead']): Partial<CreateValues> {
  return {
    name: lead.fullName,
    // PDP-3: a masked phone is not a number to copy
    phone: /\d/.test(lead.phone) ? lead.phone : '',
    email: lead.email ?? '',
    dob: lead.dob ?? '',
    gender: (GENDERS as readonly string[]).includes(lead.gender ?? '') ? (lead.gender ?? '') : '',
    province: lead.provinceName ?? lead.province ?? '',
    address: [lead.addressLine, lead.wardName].filter(Boolean).join(', '),
  }
}

/** MAN-1 to MAN-5 + section 16.6: "Thêm khách hàng", on a policy given by its number; the policy's details come later. */
export function CreateClientForm({ onClose, onCreated, fromLead }: { onClose: () => void; onCreated: (id: string) => void; /** Decided 10/12/2026: "Đã chốt" turns this lead into the client; its agent keeps it. */ fromLead?: LeadDetail['lead'] }) {
  const { data: me } = useMe()
  const queryClient = useQueryClient()
  // MAN-3: managers and GAD pick the agent from the tree (AGT-9); a FC's client is theirs
  // Changed 27/11/2026: only the GA director gives a new client to another agent
  const picksAgent = runsGa(me) && !fromLead
  const tree = useQuery({ ...queries.agentTree(), enabled: picksAgent })
  const form = useForm<CreateValues>({
    resolver: zodResolver(fromLead ? convertSchema : createSchema),
    mode: 'onTouched',
    defaultValues: {
      ...emptyClient(),
      ...(fromLead && leadValues(fromLead)),
      policyNo: fromLead?.policyNo ?? '',
      applicationNo: fromLead?.applicationNo ?? '',
      role: fromLead ? 'PO' : '',
      agentCode: me?.user.agentCode ?? '',
      policyInsured: '',
      policyStatus: '',
      policyEffective: '',
      policyMaturity: '',
      policyFrequency: '',
      policyPlanned: '',
      policyBase: '',
      policyUnpaid: '',
      policyApl: '',
      policyBeneficiary: '',
    },
  })
  const { errors } = form.formState
  // Decided 07/12/2026: the policy holder must carry a client code
  const role = useWatch({ control: form.control, name: 'role' })
  const save = useMutation({
    mutationFn: async (values: CreateValues) => {
      const body = { policyNo: values.policyNo, role: values.role as PolicyRole, ...clientBody(values, false), policy: policyDetails(values) }
      // Decided 10/12/2026: the lead is won, the client added and the two linked in one step
      if (fromLead) return { id: (await api.post<{ clientId: string }>(`/leads/${fromLead.id}/convert`, { ...body, applicationNo: values.applicationNo })).clientId }
      return api.post<{ id: string }>('/clients', { ...body, agentCode: text(values.agentCode) })
    },
    onSuccess: async ({ id }, values) => {
      await queryClient.invalidateQueries({ queryKey: keys.clients })
      if (fromLead) await queryClient.invalidateQueries({ queryKey: keys.leads })
      if (fromLead) toast.success(t('toast.leadConverted', { name: values.name }), t('toast.leadConvertedDetail'))
      else toast.success(t('toast.clientCreated', { name: values.name }))
      onCreated(id)
    },
    onError: (error) => placeError(error, form.setError as never, CLIENT_ERRORS),
  })
  const formError = save.isError && !(save.error instanceof ApiError && (save.error.issues?.length || CLIENT_ERRORS[save.error.code as keyof typeof CLIENT_ERRORS])) ? errorMessage(save.error) : undefined

  return (
    <DialogForm onSubmit={form.handleSubmit((values) => save.mutate(values))} onCancel={onClose} submitLabel={t(fromLead ? 'leads.convertSubmit' : 'clients.saveClient')} pending={save.isPending} error={formError}>
      <p className="mb-3 text-caption text-ink-meta">{t(fromLead ? 'leads.convertHint' : 'clients.policyNoHint')}</p>
      <FormSection title={t('clients.sectionPolicy')} icon={FileText}>
        {/* Decided 22/12/2026 (owner): the application number entered at "Đã nộp HSYCBH", filled in */}
        {fromLead && (
          <Field label={t('leads.convertApplicationNo')} htmlFor="client-application-no" required error={errors.applicationNo?.message}>
            <Input id="client-application-no" maxLength={20} placeholder={t('placeholder.applicationNo')} aria-invalid={!!errors.applicationNo} {...form.register('applicationNo')} />
          </Field>
        )}
        <Field label={t('clients.policyNoLabel')} htmlFor="client-policy-no" required error={errors.policyNo?.message}>
          <Input id="client-policy-no" inputMode="numeric" maxLength={9} placeholder={t('placeholder.policyNo')} aria-invalid={!!errors.policyNo} {...form.register('policyNo')} />
        </Field>
        <Field label={t('clients.policyRole')} htmlFor="client-role" required error={errors.role?.message}>
          <Select id="client-role" aria-invalid={!!errors.role} {...form.register('role')}>
            <option value="">{t('clients.chooseRole')}</option>
            {POLICY_ROLES.map((role) => (
              <option key={role} value={role}>
                {t(`clients.roleName${role}`)}
              </option>
            ))}
          </Select>
        </Field>
        <SuccessCodeField register={form.register as never} error={errors.successCode?.message} id="client-success-code" required={role === 'PO'} />
        {/* Decided 07/12/2026: the policy columns of the client file, in its order */}
        <Field label={t('contracts.col.insured')} htmlFor="client-policy-insured" hint={t('clients.policyInsuredHint')} error={errors.policyInsured?.message}>
          <Input id="client-policy-insured" placeholder={t('placeholder.name')} aria-invalid={!!errors.policyInsured} {...form.register('policyInsured')} />
        </Field>
        {fromLead ? (
          // Decided 21/12/2026 (owner): typed words such as "Đã phát hành" matched no Success status
          <Field label={t('contracts.col.status')} htmlFor="client-policy-status" required error={errors.policyStatus?.message}>
            <Controller
              control={form.control}
              name="policyStatus"
              render={({ field }) => (
                <ChoiceChips
                  ref={field.ref}
                  id="client-policy-status"
                  label={t('contracts.col.status')}
                  invalid={!!errors.policyStatus}
                  value={field.value ?? ''}
                  onChange={field.onChange}
                  onBlur={field.onBlur}
                  options={CONVERT_POLICY_STATUSES.map((value) => ({ value, status: policyStatus(value)! }))}
                />
              )}
            />
          </Field>
        ) : (
          <Field label={t('contracts.col.status')} htmlFor="client-policy-status" error={errors.policyStatus?.message}>
            <Input id="client-policy-status" placeholder={t('placeholder.policyStatus')} aria-invalid={!!errors.policyStatus} {...form.register('policyStatus')} />
          </Field>
        )}
        <Field label={t('contracts.col.frequency')} htmlFor="client-policy-frequency">
          <Select id="client-policy-frequency" {...form.register('policyFrequency')}>
            <option value="">{t('clients.none')}</option>
            {PREMIUM_FREQUENCIES.map((value) => (
              <option key={value}>{value}</option>
            ))}
          </Select>
        </Field>
        <Field label={t('contracts.col.effective')} htmlFor="client-policy-effective" error={errors.policyEffective?.message}>
          <Input id="client-policy-effective" type="date" aria-invalid={!!errors.policyEffective} {...form.register('policyEffective')} />
        </Field>
        <Field label={t('contracts.col.maturity')} htmlFor="client-policy-maturity" error={errors.policyMaturity?.message}>
          <Input id="client-policy-maturity" type="date" aria-invalid={!!errors.policyMaturity} {...form.register('policyMaturity')} />
        </Field>
        <Field label={t('contracts.col.split')} htmlFor="client-policy-split" hint={t('clients.policySplitHint')}>
          <Input id="client-policy-split" value="100%" readOnly />
        </Field>
        <Field label={t('contracts.col.planned')} htmlFor="client-policy-planned" error={errors.policyPlanned?.message}>
          <Input id="client-policy-planned" inputMode="numeric" placeholder={t('placeholder.money')} aria-invalid={!!errors.policyPlanned} {...form.register('policyPlanned')} />
        </Field>
        <Field label={t('contracts.col.base')} htmlFor="client-policy-base" error={errors.policyBase?.message}>
          <Input id="client-policy-base" inputMode="numeric" placeholder={t('placeholder.money')} aria-invalid={!!errors.policyBase} {...form.register('policyBase')} />
        </Field>
        <Field label={t('contracts.col.unpaid')} htmlFor="client-policy-unpaid" error={errors.policyUnpaid?.message}>
          <Input id="client-policy-unpaid" inputMode="numeric" placeholder={t('placeholder.money')} aria-invalid={!!errors.policyUnpaid} {...form.register('policyUnpaid')} />
        </Field>
        <Field label={t('contracts.col.apl')} htmlFor="client-policy-apl" error={errors.policyApl?.message}>
          <Input id="client-policy-apl" inputMode="numeric" placeholder={t('placeholder.money')} aria-invalid={!!errors.policyApl} {...form.register('policyApl')} />
        </Field>
        <Field label={t('contracts.col.beneficiary')} htmlFor="client-policy-beneficiary">
          <YesNoChips control={form.control as never} name="policyBeneficiary" id="client-policy-beneficiary" label={t('contracts.col.beneficiary')} />
        </Field>
      </FormSection>
      <ClientFields register={form.register as never} control={form.control as never} errors={errors as never} />
      {picksAgent && (
        <FormSection title={t('clients.sectionAgent')} icon={UserPen}>
          <Field label={t('clients.belongsTo')} htmlFor="client-agent" required={!me?.user.agentCode} error={errors.agentCode?.message}>
            <Select id="client-agent" aria-invalid={!!errors.agentCode} {...form.register('agentCode')}>
              <option value="">{me?.user.agentCode ? t('clients.belongsToMe') : t('clients.chooseAgent')}</option>
              {pickerRows(tree.data?.items ?? []).map((row) => (
                <option key={row.agent.agentCode} value={row.agent.agentCode}>
                  {pickerLabel(row)}
                </option>
              ))}
            </Select>
          </Field>
        </FormSection>
      )}
    </DialogForm>
  )
}

/**
 * Hidden for now at the project owner's request (26/11/2026): loyalty points and "ID card updated"
 * are not typed by hand (D-Connect was dropped on 29/11/2026). Success imports still fill them and the client page still shows
 * them. Set to true to bring the fields back.
 */
const SHOW_SUCCESS_FLAGS: boolean = false

/** The client fields as the API takes them. On edit an emptied field is sent as null (MAN-6). */
function clientBody(values: ClientValues, editing: boolean) {
  const clear = (value: unknown) => (value === undefined && editing ? null : value)
  return {
    name: values.name.trim(),
    // Decided 07/12/2026: the code is never removed, so a blank one is left out
    successCode: text(values.successCode),
    phone: clear(text(values.phone)),
    email: clear(text(values.email)),
    homePhone: clear(text(values.homePhone)),
    address: clear(text(values.address)),
    careInfo: clear(text(values.careInfo)),
    province: clear(text(values.province)),
    usesDconnect: clear(bool(values.usesDconnect)),
    ekycRegisteredAt: clear(moment(values.ekycRegisteredAt)),
    tier: clear(text(values.tier)),
    dob: clear(text(values.dob)),
    gender: clear(text(values.gender)),
    maritalStatus: clear(text(values.maritalStatus)),
    ekycRegistered: clear(bool(values.ekycRegistered)),
    // Hidden fields are left out, so an edit keeps what Success sent
    ...(SHOW_SUCCESS_FLAGS && {
      loyaltyPoints: clear(num(values.loyaltyPoints)),
      idUpdated: clear(bool(values.idUpdated)),
    }),
  }
}

const EDIT_ERRORS = { invalid_phone: 'phone', invalid_client_code: 'successCode', client_code_exists: 'successCode' }

/** MAN-6: "Sửa thông tin". */
export function EditClientForm({ detail, onClose }: { detail: ClientDetail; onClose: () => void }) {
  const queryClient = useQueryClient()
  const { client } = detail
  // A client that has a code keeps one; one from before 07/12/2026 without a code may get one later
  const hasCode = !!client.successCode
  const form = useForm<ClientValues>({
    resolver: zodResolver(hasCode ? clientSchema.extend({ successCode: requiredSuccessCode }) : clientSchema),
    mode: 'onTouched',
    defaultValues: {
      name: client.name,
      successCode: client.successCode ?? '',
      phone: client.phone ?? '',
      email: client.email ?? '',
      homePhone: client.homePhone ?? '',
      address: client.address ?? '',
      careInfo: client.careInfo ?? '',
      province: client.province ?? '',
      usesDconnect: choice(client.usesDconnect),
      ekycRegisteredAt: localMoment(client.ekycRegisteredAt),
      tier: client.tier ?? '',
      dob: client.dob ?? '',
      gender: client.gender ?? '',
      maritalStatus: client.maritalStatus ?? '',
      loyaltyPoints: client.loyaltyPoints === null ? '' : String(client.loyaltyPoints),
      ekycRegistered: choice(client.ekycRegistered),
      idUpdated: choice(client.idUpdated),
    },
  })
  const save = useMutation({
    mutationFn: (values: ClientValues) => {
      const body: Partial<ReturnType<typeof clientBody>> = clientBody(values, true)
      // PDP-3 (03/12/2026): contact data goes back only when the person changed it, so a masked
      // value someone else sees (the director edits clients too) never overwrites the real one
      for (const field of CONTACT_FIELDS) if (!form.formState.dirtyFields[field]) delete body[field]
      // The API takes only Nam or Nữ; an odd stored value left as it was is not sent, so it never blocks saving the rest
      const stored = oddGender(client.gender)
      if (stored && values.gender === stored) delete body.gender
      return api.patch(`/clients/${client.id}`, body)
    },
    onSuccess: async (_, values) => {
      await queryClient.invalidateQueries({ queryKey: keys.clients })
      toast.success(t('toast.clientUpdated', { name: values.name }))
      onClose()
    },
    onError: (error) => placeError(error, form.setError as never, EDIT_ERRORS),
  })
  return (
    <DialogForm onSubmit={form.handleSubmit((values) => save.mutate(values))} onCancel={onClose} submitLabel={t('common.save')} pending={save.isPending} error={save.isError && !(save.error instanceof ApiError && (save.error.issues?.length || EDIT_ERRORS[save.error.code as keyof typeof EDIT_ERRORS])) ? errorMessage(save.error) : undefined}>
      <p className="mb-3 text-caption text-ink-meta">{t('clients.editHint')}</p>
      <ClientFields register={form.register} control={form.control} errors={form.formState.errors} prefix="edit-client" storedGender={client.gender} masked={CONTACT_FIELDS.filter((field) => client[field] === MASKED)} codeRequired={hasCode} />
    </DialogForm>
  )
}

const numText = (value: number | null) => (value === null ? '' : String(value))

/** POL-1 + POL-4: "Thêm hợp đồng" (with a number) or "Sửa hợp đồng" (lines replaced as a whole). */
export function PolicyForm({ clientId, policy, onClose }: { clientId: string; policy?: ClientPolicy; onClose: () => void }) {
  const queryClient = useQueryClient()
  const editing = !!policy
  // Lines from a Success file are left as they are: POL-4 replaces only lines entered by hand
  const editableLines = !policy || policy.manual
  // TENANT-5: a line keeps its product even if the catalogue hides it now, under the name it had
  const kept = new Map((policy?.products ?? []).flatMap((product) => (product.productCode ? [[product.productCode, product.catalogueName ?? product.productName ?? product.productCode] as const] : [])))
  const form = useForm<PolicyValues>({
    resolver: zodResolver(editing ? policySchema : policySchema.extend({ policyNo })),
    mode: 'onTouched',
    defaultValues: policy
      ? {
          policyNo: policy.policyNo,
          status: policy.status ?? '',
          effectiveDate: policy.effectiveDate ?? '',
          maturityDate: policy.maturityDate ?? '',
          premiumFrequency: policy.premiumFrequency ?? '',
          basePremiumVnd: numText(policy.basePremiumVnd),
          premiumDueDate: policy.premiumDueDate ?? '',
          plannedPremiumVnd: numText(policy.plannedPremiumVnd),
          unpaidPremiumVnd: numText(policy.unpaidPremiumVnd),
          aplDebtVnd: numText(policy.aplDebtVnd),
          hasBeneficiary: choice(policy.hasBeneficiary),
          contactAddress: '',
          sumAssuredVnd: numText(policy.sumAssuredVnd),
          graceEndDate: policy.graceEndDate ?? '',
          advancePremiumVnd: numText(policy.advancePremiumVnd),
          totalPaidPremiumVnd: numText(policy.totalPaidPremiumVnd),
          basicPremiumVnd: numText(policy.basicPremiumVnd),
          topUpPremiumVnd: numText(policy.topUpPremiumVnd),
          // POL-2: blank when the holder is also the main insured
          insuredName: policy.insuredClientId && policy.insuredClientId === policy.holderClientId ? '' : (policy.insuredName ?? ''),
          // Lines of a file are not edited here, and one may have no catalogue code (07/12/2026)
          products: (editableLines ? policy.products : []).map((product) => ({
            ...emptyProduct(),
            insuredName: product.insuredName === policy.insuredName ? '' : (product.insuredName ?? ''),
            productCode: product.productCode ?? '',
            sumAssuredVnd: numText(product.sumAssuredVnd),
            termYears: product.termYears === null ? '' : String(product.termYears),
            status: product.status ?? '',
            annualPremiumVnd: numText(product.annualPremiumVnd),
            productRole: product.productRole,
            startDate: product.startDate ?? '',
          })),
        }
      : emptyPolicy(),
  })
  const save = useMutation({
    mutationFn: (values: PolicyValues) => {
      const body = policyBody(values)
      if (editing) {
        // Lines from Success stay as they are, so they are not sent (POL-4 replaces only what is sent)
        const fields = { ...body, products: undefined }
        return api.patch(`/clients/${clientId}/policies/${policy.policyNo}`, editableLines ? body : fields)
      }
      return api.post(`/clients/${clientId}/policies`, { policyNo: values.policyNo, ...body })
    },
    onSuccess: async (_, values) => {
      await queryClient.invalidateQueries({ queryKey: keys.clients })
      toast.success(t(editing ? 'toast.policyUpdated' : 'toast.policyAdded', { no: values.policyNo }), editing ? t('toast.policyUpdatedDetail') : undefined)
      onClose()
    },
    onError: (error) => placeError(error, form.setError as never, { policy_exists: 'policyNo', invalid_policy_no: 'policyNo' }),
  })
  const shownOnField = save.error instanceof ApiError && (save.error.issues?.length || ['policy_exists', 'invalid_policy_no'].includes(save.error.code))
  return (
    <DialogForm
      onSubmit={form.handleSubmit((values) => save.mutate(values))}
      onCancel={onClose}
      submitLabel={editing ? t('common.save') : t('clients.addPolicy')}
      pending={save.isPending}
      error={save.isError && !shownOnField ? errorMessage(save.error) : undefined}
    >
      {editing && <p className="mb-3 text-caption text-ink-meta">{t('clients.policyEditHint')}</p>}
      <PolicyFields control={form.control as never} register={form.register as never} errors={form.formState.errors} name="" showNumber={!editing} editableLines={editableLines} kept={kept} addressKept={!!policy?.hasContactAddress} />
    </DialogForm>
  )
}
