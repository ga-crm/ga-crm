import { zodResolver } from '@hookform/resolvers/zod'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useForm } from 'react-hook-form'
import { z } from 'zod'
import { DialogForm, Field, Input, Select, Textarea, WIDE_FORM_GRID } from './ui'
import { t } from '../i18n'
import { api, ApiError, errorMessage } from '../lib/api'
import { PRODUCT_CODE, roleOfType } from '../lib/productFile'
import { keys } from '../lib/queries'
import { toast } from '../lib/toast'
import { PRODUCT_ROLES, PRODUCT_TYPES, RULE_STATUSES } from '../lib/types'
import type { Product, ProductRow, SaveProductsResult } from '../lib/types'
import { optionalText, requiredText } from '../lib/validation'

const age = z.string().trim().regex(/^(\d{1,2}|1[01]\d|120)?$/, t('validation.age'))

// Section 19.9: the columns of 11_Products, with the API's limits
const schema = z.object({
  productCode: z.string().trim().regex(PRODUCT_CODE, t('validation.productCode')),
  productName: requiredText(200),
  productRole: z.string().min(1, t('validation.productRole')),
  productType: optionalText(100),
  category: optionalText(100),
  minEntryAge: age,
  maxEntryAge: age,
  maxCoverAge: age,
  gender: optionalText(30),
  waitingPeriod: optionalText(200),
  keyBenefits: optionalText(4000),
  fitRule: optionalText(4000),
  triggerEvent: optionalText(4000),
  ruleStatus: z.enum(RULE_STATUSES),
})
type FormValues = z.infer<typeof schema>

const blank = (value: string) => value.trim() || null
const years = (value: string) => (value.trim() === '' ? null : Number(value))
const numText = (value: number | null) => (value === null ? '' : String(value))

/** The row the API takes; a blank field is sent as null, so an edit can clear it. */
const toRow = (values: FormValues): ProductRow => ({
  productCode: values.productCode.trim(),
  productName: values.productName.trim(),
  productRole: values.productRole,
  productType: blank(values.productType),
  category: blank(values.category),
  minEntryAge: years(values.minEntryAge),
  maxEntryAge: years(values.maxEntryAge),
  maxCoverAge: years(values.maxCoverAge),
  gender: blank(values.gender),
  waitingPeriod: blank(values.waitingPeriod),
  keyBenefits: blank(values.keyBenefits),
  fitRule: blank(values.fitRule),
  triggerEvent: blank(values.triggerEvent),
  ruleStatus: values.ruleStatus,
})

/** API issue paths are `rows.0.<field>`; the form has the same field names. */
const issueField = (path: string) => path.replace(/^rows\.\d+\./, '') as keyof FormValues

/** TENANT-5: "Thêm sản phẩm", or editing one (its code cannot change: it is the key). */
export function ProductForm({ product, onClose }: { product?: Product; onClose: () => void }) {
  const queryClient = useQueryClient()
  const editing = !!product
  const form = useForm<FormValues>({
    resolver: zodResolver(schema),
    mode: 'onTouched',
    defaultValues: {
      productCode: product?.productCode ?? '',
      productName: product?.productName ?? '',
      productRole: product?.productRole ?? '',
      productType: product?.productType ?? '',
      category: product?.category ?? '',
      minEntryAge: numText(product?.minEntryAge ?? null),
      maxEntryAge: numText(product?.maxEntryAge ?? null),
      maxCoverAge: numText(product?.maxCoverAge ?? null),
      gender: product?.gender ?? '',
      waitingPeriod: product?.waitingPeriod ?? '',
      keyBenefits: product?.keyBenefits ?? '',
      fitRule: product?.fitRule ?? '',
      triggerEvent: product?.triggerEvent ?? '',
      ruleStatus: product?.ruleStatus ?? 'DRAFT',
    },
  })
  const { errors } = form.formState
  const save = useMutation({
    mutationFn: (values: FormValues) => api.post<SaveProductsResult>('/platform/products', { rows: [toRow(values)] }),
    onSuccess: async ({ inserted, linked }, values) => {
      await Promise.all([queryClient.invalidateQueries({ queryKey: keys.products }), queryClient.invalidateQueries({ queryKey: keys.clients })])
      toast.success(t(inserted ? 'toast.productAdded' : 'toast.productSaved', { name: values.productName.trim() }), linked ? t('toast.productsLinked', { count: linked }) : undefined)
      onClose()
    },
    onError: (error) => {
      if (!(error instanceof ApiError)) return
      for (const issue of error.issues ?? []) {
        const field = issueField(issue.path)
        if (field in schema.shape) form.setError(field, { message: errorMessage(error) })
      }
    },
  })
  const onField = save.error instanceof ApiError && (save.error.issues ?? []).some((issue) => issueField(issue.path) in schema.shape)
  const text = (name: keyof FormValues, label: string, placeholder: string, required = false, hint?: string) => (
    <Field label={label} htmlFor={`product-${name}`} required={required} error={errors[name]?.message} hint={hint}>
      <Input id={`product-${name}`} placeholder={placeholder} aria-invalid={!!errors[name]} {...form.register(name)} />
    </Field>
  )
  const longText = (name: keyof FormValues, label: string, placeholder: string) => (
    <div className="sm:col-span-2 md:col-span-3">
      <Field label={label} htmlFor={`product-${name}`} error={errors[name]?.message}>
        <Textarea id={`product-${name}`} rows={3} placeholder={placeholder} aria-invalid={!!errors[name]} {...form.register(name)} />
      </Field>
    </div>
  )
  return (
    <DialogForm onSubmit={form.handleSubmit((values) => save.mutate(values))} onCancel={onClose} submitLabel={t('platformProducts.save')} pending={save.isPending} error={save.isError && !onField ? errorMessage(save.error) : undefined}>
      <div className={WIDE_FORM_GRID}>
        <Field label={t('products.code')} htmlFor="product-productCode" required error={errors.productCode?.message} hint={editing ? t('platformProducts.codeLocked') : t('platformProducts.codeHint')}>
          <Input id="product-productCode" readOnly={editing} maxLength={30} placeholder={t('placeholder.productCode')} aria-invalid={!!errors.productCode} {...form.register('productCode')} />
        </Field>
        <div className="sm:col-span-1 md:col-span-2">{text('productName', t('products.name'), t('placeholder.productName'), true)}</div>
        <Field label={t('products.type')} htmlFor="product-productType" error={errors.productType?.message} hint={t('platformProducts.typeHint')}>
          <Select
            id="product-productType"
            {...form.register('productType', {
              // PRD-6: the type says whether it is the main product
              onChange: (event: { target: { value: string } }) => {
                if (event.target.value) form.setValue('productRole', roleOfType(event.target.value), { shouldValidate: true })
              },
            })}
          >
            <option value="">{t('placeholder.productType')}</option>
            {[...new Set([...PRODUCT_TYPES, ...(product?.productType ? [product.productType] : [])])].map((type) => (
              <option key={type}>{type}</option>
            ))}
          </Select>
        </Field>
        <Field label={t('products.role')} htmlFor="product-productRole" required error={errors.productRole?.message}>
          <Select id="product-productRole" aria-invalid={!!errors.productRole} {...form.register('productRole')}>
            <option value="">{t('placeholder.productRole')}</option>
            {PRODUCT_ROLES.map((role) => (
              <option key={role}>{role}</option>
            ))}
          </Select>
        </Field>
        {text('category', t('products.category'), t('placeholder.category'))}
        {text('gender', t('products.gender'), t('placeholder.productGender'))}
        {text('minEntryAge', t('platformProducts.minEntryAge'), t('placeholder.age'))}
        {text('maxEntryAge', t('platformProducts.maxEntryAge'), t('placeholder.age'))}
        {text('maxCoverAge', t('products.coverAge'), t('placeholder.age'))}
        {text('waitingPeriod', t('products.waitingPeriod'), t('placeholder.waitingPeriod'))}
        <Field label={t('platformProducts.ruleStatus')} htmlFor="product-ruleStatus" hint={t('platformProducts.ruleHint')}>
          <Select id="product-ruleStatus" {...form.register('ruleStatus')}>
            {RULE_STATUSES.map((status) => (
              <option key={status} value={status}>
                {t(`platformProducts.ruleStatus.${status}`)}
              </option>
            ))}
          </Select>
        </Field>
        {longText('keyBenefits', t('products.keyBenefits'), t('placeholder.keyBenefits'))}
        {longText('fitRule', t('platformProducts.fitRule'), t('placeholder.fitRule'))}
        {longText('triggerEvent', t('platformProducts.triggerEvent'), t('placeholder.triggerEvent'))}
      </div>
    </DialogForm>
  )
}
