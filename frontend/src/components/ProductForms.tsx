import { zodResolver } from '@hookform/resolvers/zod'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { FileUp } from 'lucide-react'
import { useRef, useState } from 'react'
import { useForm } from 'react-hook-form'
import { z } from 'zod'
import { Button, DialogBody, DialogFooter, DialogForm, Field, FormError, Input, Select, Textarea, WIDE_FORM_GRID } from './ui'
import { DataTable } from './DataTable'
import { t, tDynamic } from '../i18n'
import { api, ApiError, errorMessage } from '../lib/api'
import { batches, PRODUCT_CODE, readProductFile } from '../lib/productFile'
import type { ProductFilePreview } from '../lib/productFile'
import { keys } from '../lib/queries'
import { toast } from '../lib/toast'
import { PRODUCT_ROLES, RULE_STATUSES } from '../lib/types'
import type { Product, ProductRow } from '../lib/types'
import { optionalText, requiredText } from '../lib/validation'

type SaveResult = { inserted: number; updated: number }

const age = z.string().trim().regex(/^(\d{1,2}|1[01]\d|120)?$/, t('validation.age'))

// Section 19.9: the columns of 11_Products, with the API's limits
const schema = z.object({
  productCode: z.string().trim().regex(PRODUCT_CODE, t('validation.productCode')),
  productName: requiredText(200),
  productRole: z.string().min(1, t('validation.productRole')),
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
    mutationFn: (values: FormValues) => api.post<SaveResult>('/platform/products', { rows: [toRow(values)] }),
    onSuccess: async ({ inserted }, values) => {
      await queryClient.invalidateQueries({ queryKey: keys.products })
      toast.success(t(inserted ? 'toast.productAdded' : 'toast.productSaved', { name: values.productName.trim() }))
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

/** TENANT-5 + section 17: the 11_Products file, read here and sent 500 valid rows at a time. */
export function ProductFileForm({ onClose }: { onClose: () => void }) {
  const queryClient = useQueryClient()
  const picker = useRef<HTMLInputElement>(null)
  const [file, setFile] = useState<File | null>(null)
  const [preview, setPreview] = useState<ProductFilePreview | null>(null)
  const [readError, setReadError] = useState<string | null>(null)
  const [sent, setSent] = useState(0)
  const rows = preview?.rows ?? []

  const upload = useMutation({
    mutationFn: async () => {
      const total = { inserted: 0, updated: 0 }
      setSent(0)
      for (const group of batches(rows)) {
        const saved = await api.post<SaveResult>('/platform/products', { rows: group, fromFile: true })
        total.inserted += saved.inserted
        total.updated += saved.updated
        setSent((done) => done + group.length)
      }
      return total
    },
    onSuccess: ({ inserted, updated }) => {
      const skipped = preview?.problems.length ?? 0
      const message = t('toast.productsImported', { file: file?.name ?? '', inserted, updated })
      if (skipped > 0) toast.warning(message, t('toast.productsSkipped', { count: skipped }))
      else toast.success(message)
      onClose()
    },
    // Batches already saved stay saved, so the list must show them either way
    onSettled: () => queryClient.invalidateQueries({ queryKey: keys.products }),
  })

  const choose = async (picked: File) => {
    upload.reset()
    setFile(picked)
    setPreview(null)
    setReadError(null)
    try {
      const read = await readProductFile(picked)
      if (!read) setReadError(t('platformProducts.noSheet'))
      else if (read.missingHeaders.length > 0) setReadError(t('platformProducts.missingHeaders', { sheet: read.sheet, headers: read.missingHeaders.join(', ') }))
      else setPreview(read)
    } catch {
      setReadError(t('platformProducts.readFailed'))
    }
  }

  const failure = upload.isError ? (sent > 0 ? t('platformProducts.partialFailed', { done: sent, total: rows.length, error: errorMessage(upload.error) }) : errorMessage(upload.error)) : undefined
  return (
    <>
      <DialogBody>
        <p className="mb-3 text-caption text-ink-meta">{t('platformProducts.uploadHint')}</p>
        <div className="flex flex-wrap items-center gap-3">
          <Button variant="secondary" disabled={upload.isPending} onClick={() => picker.current?.click()}>
            <FileUp aria-hidden size={16} />
            {t('platformProducts.chooseFile')}
          </Button>
          <input
            ref={picker}
            type="file"
            accept=".xlsx,.xls,.csv"
            hidden
            onChange={(event) => {
              const picked = event.target.files?.[0]
              event.target.value = ''
              if (picked) void choose(picked)
            }}
          />
          <span className="min-w-0 flex-1 truncate text-caption text-ink-body" title={file?.name}>
            {file ? file.name : t('platformProducts.noFile')}
          </span>
        </div>
        {/* Reserved line, so the dialog keeps its height while a file is read */}
        <p aria-live="polite" className="mt-3 min-h-[42px] text-caption text-ink-body">
          {preview && t('platformProducts.summary', { sheet: preview.sheet, found: preview.found, valid: preview.rows.length, invalid: preview.problems.length })}
          {upload.isPending && <span className="block text-ink-meta">{t('platformProducts.progress', { done: sent, total: rows.length })}</span>}
        </p>
        <h3 className="mb-1 text-caption font-medium text-ink">{t('platformProducts.problemsTitle')}</h3>
        <div className="h-48 overflow-auto">
          {preview && preview.problems.length > 0 ? (
            <DataTable<ProductFilePreview['problems'][number]>
              rows={preview.problems}
              rowKey="r"
              minWidth={480}
              fill={false}
              columns={[
                { key: 'row', title: t('platformProducts.row'), width: 72, className: 'tabular-nums', render: (_value, problem) => problem.r },
                { key: 'code', title: t('products.code'), width: 150, ellipsis: true, render: (_value, problem) => <span title={problem.code ?? undefined}>{problem.code ?? '-'}</span> },
                { key: 'reasons', title: t('platformProducts.reasons'), width: 258, render: (_value, problem) => problem.reasons.map((reason) => tDynamic(`products.problem.${reason}`, reason)).join(', ') },
              ]}
            />
          ) : (
            <p className="h-full rounded-md border border-band p-3 text-caption text-ink-meta">-</p>
          )}
        </div>
        <FormError message={readError ?? failure} />
      </DialogBody>
      <DialogFooter>
        <Button variant="secondary" disabled={upload.isPending} onClick={onClose}>
          {t('common.cancel')}
        </Button>
        <Button disabled={rows.length === 0 || upload.isPending} onClick={() => upload.mutate()}>
          {t('platformProducts.submit', { count: rows.length })}
        </Button>
      </DialogFooter>
    </>
  )
}
