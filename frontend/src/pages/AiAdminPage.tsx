import { zodResolver } from '@hookform/resolvers/zod'
import { useMutation, useQueries, useQuery, useQueryClient } from '@tanstack/react-query'
import { Brain, Gauge, Route, Zap } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useForm, useWatch, Controller } from 'react-hook-form'
import type { UseFormReturn } from 'react-hook-form'
import { z } from 'zod'
import { Alert, Badge, Button, ConfirmDialog, Container, Dialog, DialogForm, Field, FormError, Input, PageHeader, Panel, Select, Spinner, Switch } from '../components/ui'
import { formatDateTime, t } from '../i18n'
import type { MessageKey } from '../i18n'
import { api, errorMessage } from '../lib/api'
import { keys, queries } from '../lib/queries'
import { toast } from '../lib/toast'
import type { AiSettings, AiTier } from '../lib/types'
import { useUrlState } from '../lib/useUrlState'
import { cn } from '../lib/utils'

const TIERS: AiTier[] = ['FAST', 'BALANCED', 'DEEP']
const SLOTS = [...TIERS, 'router'] as const
type Slot = (typeof SLOTS)[number]
type Provider = AiSettings['providers'][number]

const model = z.string().trim().min(1, t('validation.required')).max(100).regex(/^[\w.:/-]+$/, t('ai.modelInvalid'))
const schema = z.object({
  enabled: z.boolean(),
  monthlyTokenLimit: z.coerce.number<string>().int(t('ai.limitInvalid')).min(0, t('ai.limitInvalid')),
  ...Object.fromEntries(SLOTS.flatMap((slot) => [[`${slot}_provider`, z.string().min(1)], [`${slot}_model`, model]])),
}) as z.ZodObject<{ enabled: z.ZodBoolean; monthlyTokenLimit: z.ZodCoercedNumber<string> } & Record<`${Slot}_${'provider' | 'model'}`, z.ZodString>>
type Values = z.input<typeof schema>
type Parsed = z.output<typeof schema>

const refOf = (settings: AiSettings, slot: Slot) => (slot === 'router' ? settings.router : settings.tiers[slot])
const toValues = (settings: AiSettings): Values =>
  ({
    enabled: settings.enabled,
    monthlyTokenLimit: String(settings.monthlyTokenLimit),
    ...Object.fromEntries(SLOTS.flatMap((slot) => [[`${slot}_provider`, refOf(settings, slot).provider], [`${slot}_model`, refOf(settings, slot).model]])),
  }) as Values

const tokens = (value: number) => new Intl.NumberFormat('vi-VN').format(value)

function KeyStatus({ provider }: { provider: Provider }) {
  if (provider.keyUnreadable) return <Badge tone="danger">{t('ai.keyUnreadable')}</Badge>
  if (provider.keySource === 'GA') return <Badge tone="success">{t('ai.keyOwn', { last4: provider.last4 ?? '' })}</Badge>
  if (provider.keySource === 'PLATFORM') return <Badge tone="info">{t('ai.keyPlatform')}</Badge>
  return <Badge tone="muted">{t('ai.keyNone')}</Badge>
}

/** AI-15: the key is typed here and sent once; it never comes back from the API. */
function KeyForm({ provider, onClose }: { provider: Provider; onClose: () => void }) {
  const queryClient = useQueryClient()
  const [apiKey, setApiKey] = useState('')
  const save = useMutation({
    mutationFn: () => api.put<{ last4: string }>(`/ai/admin/keys/${provider.provider}`, { apiKey: apiKey.trim() }),
    onSuccess: async ({ last4 }) => {
      await queryClient.invalidateQueries({ queryKey: keys.ai })
      toast.success(t('toast.aiKeySaved', { provider: provider.label, last4 }), t('toast.aiKeySavedDetail'))
      onClose()
    },
  })
  const tooShort = apiKey.trim().length > 0 && apiKey.trim().length < 8
  return (
    <DialogForm
      onSubmit={(event) => {
        event.preventDefault()
        if (apiKey.trim().length >= 8) save.mutate()
      }}
      onCancel={onClose}
      submitLabel={t('ai.saveKey')}
      pending={save.isPending}
      submitDisabled={apiKey.trim().length < 8}
      error={save.isError ? errorMessage(save.error) : undefined}
    >
      <p className="mb-3 text-caption text-ink-meta">{t('ai.keyHelp')}</p>
      <Field label={t('ai.apiKey')} htmlFor="ai-key" required error={tooShort ? t('ai.keyTooShort') : undefined}>
        <Input id="ai-key" type="password" autoComplete="off" maxLength={500} placeholder={t('placeholder.apiKey')} value={apiKey} aria-invalid={tooShort} onChange={(event) => setApiKey(event.target.value)} />
      </Field>
    </DialogForm>
  )
}

/** Section heading of a panel: the title, then a line on what the section does. */
function SectionTitle({ title, hint }: { title: string; hint?: string }) {
  return (
    <div className="mb-4">
      <h2 className="text-subhead text-ink">{title}</h2>
      {hint && <p className="mt-1.5 max-w-3xl text-caption text-ink-meta">{hint}</p>}
    </div>
  )
}

/**
 * Decided 01/12/2026: one card per provider in a grid, so a fourth or fifth provider from the API
 * only adds a card. The tile shows the provider's first letter, never a logo.
 */
function ProviderCard({ provider, onKey, onRemove }: { provider: Provider; onKey: () => void; onRemove: () => void }) {
  const check = useMutation({
    mutationFn: () => api.post<{ model: string }>(`/ai/admin/keys/${provider.provider}/test`),
    onSuccess: ({ model }) => toast.success(t('toast.aiKeyWorks', { provider: provider.label, model })),
    onError: (error) => toast.error(t('toast.aiKeyFailed', { provider: provider.label }), errorMessage(error)),
  })
  return (
    <li className="flex min-w-0 flex-col gap-3 rounded-lg border border-band p-4">
      <div className="flex min-w-0 items-start gap-3">
        <span aria-hidden className={cn('flex size-10 flex-none items-center justify-center rounded-md text-link font-semibold', provider.ready ? 'bg-band-blue text-primary-deep' : 'bg-chrome text-ink-meta')}>
          {provider.label.trim().charAt(0).toUpperCase()}
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-link font-medium text-ink" title={provider.label}>
            {provider.label}
          </p>
          <div className="mt-1 flex">
            <KeyStatus provider={provider} />
          </div>
        </div>
      </div>
      <p className="flex-1 text-caption text-ink-meta">{provider.keyUpdatedAt ? t('ai.keyUpdated', { at: formatDateTime(provider.keyUpdatedAt) }) : provider.keySource === 'PLATFORM' ? t('ai.platformHint') : t('ai.noKeyHint')}</p>
      <div className="flex flex-wrap gap-2 border-t border-band pt-3">
        <Button variant="secondary" onClick={onKey}>
          {provider.last4 ? t('ai.replaceKey') : t('ai.enterKey')}
        </Button>
        <Button variant="ghost" disabled={!provider.ready || check.isPending} onClick={() => check.mutate()}>
          {t('ai.testKey')}
        </Button>
        {provider.last4 && (
          <Button variant="ghost" onClick={onRemove}>
            {t('ai.removeKey')}
          </Button>
        )}
      </div>
    </li>
  )
}

/** An icon per tier, so the four rows read at a glance. */
const SLOT_ICONS: Record<Slot, LucideIcon> = { FAST: Zap, BALANCED: Gauge, DEEP: Brain, router: Route }

/** One tier (or the router): a provider and a model, with the live list as suggestions (AI-17). */
function ModelSlot({ slot, settings, models, listErrors, form }: { slot: Slot; settings: AiSettings; models: Map<string, string[] | undefined>; listErrors: Map<string, Error | null>; form: UseFormReturn<Values, unknown, Parsed> }) {
  const providerId = useWatch({ control: form.control, name: `${slot}_provider` })
  const value = useWatch({ control: form.control, name: `${slot}_model` })
  const provider = settings.providers.find((item) => item.provider === providerId)
  const list = models.get(providerId)
  const error = form.formState.errors[`${slot}_model`]?.message
  const suggested = provider?.suggested[slot === 'router' ? 'FAST' : slot] ?? ''
  const listError = listErrors.get(providerId)
  const hint = list
    ? list.includes(String(value).trim())
      ? t('ai.modelListed')
      : t('ai.modelMissing')
    : listError
      ? t('ai.modelListFailed', { error: errorMessage(listError), model: suggested })
      : provider?.ready
        ? t('ai.modelLoading', { model: suggested })
        : t('ai.modelSuggested', { model: suggested })
  const Icon = SLOT_ICONS[slot]
  // Decided 01/12/2026: the tier names the row; provider and model sit side by side in columns that
  // may shrink (minmax 0), so a long model name or hint never pushes past the panel. The breakpoints
  // follow the panel's own width (container queries), not the window's, since a side column takes room
  return (
    <div className="grid gap-x-4 gap-y-3 border-t border-band py-4 first:border-t-0 first:pt-0 last:pb-0 @3xl:grid-cols-[13rem_minmax(0,1fr)]">
      <div className="flex min-w-0 items-start gap-3 @3xl:pt-6">
        <span aria-hidden className="flex size-9 flex-none items-center justify-center rounded-md bg-chrome text-ink-meta">
          <Icon size={18} />
        </span>
        <div className="min-w-0">
          <h3 className="text-link font-medium text-ink">{t(`ai.slot.${slot}` as MessageKey)}</h3>
          <p className="text-caption text-ink-meta">{t(`ai.slotHint.${slot}` as MessageKey)}</p>
        </div>
      </div>
      <div className="grid min-w-0 gap-x-4 @md:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]">
        <Field label={t('ai.provider')} htmlFor={`ai-${slot}-provider`}>
          <Select
            id={`ai-${slot}-provider`}
            {...form.register(`${slot}_provider`, {
              onChange: (event: { target: { value: string } }) => {
                const next = settings.providers.find((item) => item.provider === event.target.value)
                if (next) form.setValue(`${slot}_model`, next.suggested[slot === 'router' ? 'FAST' : slot], { shouldDirty: true })
              },
            })}
          >
            {settings.providers.map((item) => (
              <option key={item.provider} value={item.provider}>
                {item.label}
                {item.ready ? '' : ` (${t('ai.keyNone')})`}
              </option>
            ))}
          </Select>
        </Field>
        <Field label={t('ai.model')} htmlFor={`ai-${slot}-model`} required error={error} hint={hint}>
          <Input id={`ai-${slot}-model`} list={`ai-models-${providerId}`} maxLength={100} placeholder={t('placeholder.aiModel')} aria-invalid={!!error} {...form.register(`${slot}_model`)} />
        </Field>
      </div>
    </div>
  )
}

/** This month's tokens against the saved limit, as a bar; 0 means no limit, so no bar. */
function Usage({ used, limit }: { used: number; limit: number }) {
  const percent = limit > 0 ? Math.min(100, Math.round((used / limit) * 100)) : null
  return (
    <div>
      <p className="text-caption text-ink-meta">{t('ai.usedThisMonth')}</p>
      <p className="mt-0.5 text-page-title text-ink tabular-nums">{tokens(used)}</p>
      {percent === null ? (
        <p className="mt-1 text-caption text-ink-meta">{t('ai.noLimit')}</p>
      ) : (
        <>
          <div role="meter" aria-label={t('ai.usedThisMonth')} aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent} className="mt-2 h-2 overflow-hidden rounded-sm bg-band">
            <div className={cn('h-full rounded-sm transition-[width] duration-200 ease-out motion-reduce:transition-none', percent >= 100 ? 'bg-alert' : 'bg-chart-1')} style={{ width: `${percent}%` }} />
          </div>
          <p className="mt-1.5 text-caption text-ink-meta">{t('ai.usedOfLimit', { percent, limit: tokens(limit) })}</p>
        </>
      )}
    </div>
  )
}

/** Section 14.10 AI-37 "Mô hình và hạn mức": keys, models by tier, router, budget, on / off. */
export function AiAdminPage() {
  const queryClient = useQueryClient()
  const url = useUrlState()
  const settings = useQuery(queries.aiSettings())
  const [removing, setRemoving] = useState<Provider | null>(null)
  const form = useForm<Values, unknown, Parsed>({ resolver: zodResolver(schema), mode: 'onTouched' })
  const { isDirty, errors } = form.formState
  const providers = settings.data?.providers ?? []
  const ready = providers.filter((item) => item.ready)
  const lists = useQueries({ queries: ready.map((item) => queries.aiModels(item.provider)) })
  const models = new Map(ready.map((item, index) => [item.provider, lists[index]?.data?.items]))
  const listErrors = new Map(ready.map((item, index) => [item.provider, lists[index]?.error ?? null]))
  const editing = providers.find((item) => item.provider === url.get('provider'))

  useEffect(() => {
    if (settings.data && !form.formState.isDirty) form.reset(toValues(settings.data))
  }, [settings.data, form])

  const save = useMutation({
    mutationFn: (values: Parsed) => {
      const record = values as unknown as Record<string, string>
      const ref = (slot: Slot) => ({ provider: record[`${slot}_provider`], model: record[`${slot}_model`].trim() })
      return api.put('/ai/admin/settings', {
        enabled: values.enabled,
        monthlyTokenLimit: values.monthlyTokenLimit,
        tiers: Object.fromEntries(TIERS.map((tier) => [tier, ref(tier)])),
        router: ref('router'),
      })
    },
    onSuccess: async (_, values) => {
      form.reset(form.getValues())
      await queryClient.invalidateQueries({ queryKey: keys.ai })
      toast.success(t('toast.aiSettingsSaved'), values.enabled ? t('toast.aiOn') : t('toast.aiOff'))
    },
  })
  const remove = useMutation({
    mutationFn: (provider: Provider) => api.delete(`/ai/admin/keys/${provider.provider}`),
    onSuccess: async (_, provider) => {
      await queryClient.invalidateQueries({ queryKey: keys.ai })
      toast.info(t('toast.aiKeyRemoved', { provider: provider.label }))
      setRemoving(null)
    },
  })

  return (
    <>
      <PageHeader
        title={t('ai.title')}
        subtitle={t('ai.subtitle')}
        action={
          <Button type="submit" form="ai-settings" disabled={!settings.data || !isDirty || save.isPending}>
            {t('common.save')}
          </Button>
        }
      />
      <Container className="min-h-0 flex-1 overflow-y-auto pb-6">
        {settings.isPending && <Spinner />}
        {settings.isError && <Alert>{errorMessage(settings.error)}</Alert>}
        {settings.data && (
          <form id="ai-settings" noValidate onSubmit={form.handleSubmit((values) => save.mutate(values))}>
            {providers.map((item) => (
              <datalist key={item.provider} id={`ai-models-${item.provider}`}>
                {(models.get(item.provider) ?? Object.values(item.suggested)).map((name) => (
                  <option key={name} value={name} />
                ))}
              </datalist>
            ))}
            {/* Decided 01/12/2026: white panels on the layout grey, 12 px apart. Keys and models (the work)
                in the main column; on / off and the monthly budget in a side column from 1280 px */}
            <div className="grid items-start gap-3 xl:grid-cols-[minmax(0,1fr)_22rem]">
              <div className="flex min-w-0 flex-col gap-3 xl:col-start-2 xl:row-start-1">
                <Panel>
                  <SectionTitle title={t('ai.status')} />
                  <label className="flex cursor-pointer items-start gap-3 rounded-md border border-band px-3.5 py-3">
                    <span className="min-w-0 flex-1">
                      <span className="block text-link text-ink">{t('ai.enabled')}</span>
                      <span className="block text-caption text-ink-meta">{ready.length === 0 ? t('ai.enabledNoKey') : t('ai.enabledHint')}</span>
                    </span>
                    <Controller control={form.control} name="enabled" render={({ field }) => <Switch ref={field.ref} className="mt-1" checked={!!field.value} onChange={field.onChange} onBlur={field.onBlur} />} />
                  </label>
                  <dl className="mt-4 grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-caption">
                    <dt className="text-ink-meta">{t('ai.readyProviders')}</dt>
                    <dd className="text-right text-ink tabular-nums">{t('ai.readyCount', { ready: ready.length, total: providers.length })}</dd>
                    {settings.data.updatedAt && (
                      <>
                        <dt className="text-ink-meta">{t('ai.lastSaved')}</dt>
                        <dd className="text-right text-ink tabular-nums">{formatDateTime(settings.data.updatedAt)}</dd>
                      </>
                    )}
                  </dl>
                </Panel>
                <Panel>
                  <SectionTitle title={t('ai.budget')} />
                  <Usage used={settings.data.usedThisMonth} limit={settings.data.monthlyTokenLimit} />
                  <div className="mt-4 border-t border-band pt-4">
                    {/* The hint is long for a side column, so it reads in full above the field rather than cut to one line under it */}
                    <p id="ai-limit-hint" className="mb-3 text-caption text-ink-meta">
                      {settings.data.planTokenLimit ? t('ai.monthlyLimitPlanHint', { max: tokens(settings.data.planTokenLimit) }) : t('ai.monthlyLimitHint')}
                    </p>
                    <Field label={t('ai.monthlyLimit')} htmlFor="ai-limit" required error={errors.monthlyTokenLimit?.message}>
                      <Input id="ai-limit" type="number" min={0} inputMode="numeric" placeholder={t('placeholder.tokens')} aria-invalid={!!errors.monthlyTokenLimit} aria-describedby="ai-limit-hint" {...form.register('monthlyTokenLimit')} />
                    </Field>
                  </div>
                </Panel>
              </div>
              <div className="flex min-w-0 flex-col gap-3 xl:col-start-1 xl:row-start-1">
                <Panel>
                  <SectionTitle title={t('ai.providers')} hint={t('ai.providersHint')} />
                  <ul className="grid gap-3 sm:grid-cols-[repeat(auto-fill,minmax(16rem,1fr))]">
                    {providers.map((item) => (
                      <ProviderCard key={item.provider} provider={item} onKey={() => url.set({ provider: item.provider }, { push: true })} onRemove={() => setRemoving(item)} />
                    ))}
                  </ul>
                </Panel>
                <Panel>
                  <SectionTitle title={t('ai.models')} hint={t('ai.modelsHint')} />
                  <div className="@container">
                    {SLOTS.map((slot) => (
                      <ModelSlot key={slot} slot={slot} settings={settings.data} models={models} listErrors={listErrors} form={form} />
                    ))}
                  </div>
                </Panel>
              </div>
            </div>
            <FormError message={save.isError ? errorMessage(save.error) : undefined} />
          </form>
        )}
      </Container>
      <Dialog title={editing ? t('ai.keyTitle', { provider: editing.label }) : ''} open={!!editing} onClose={() => url.set({ provider: null })}>
        {editing && <KeyForm key={editing.provider} provider={editing} onClose={() => url.set({ provider: null })} />}
      </Dialog>
      <ConfirmDialog
        message={removing ? t('ai.removeConfirm', { provider: removing.label }) : null}
        danger
        pending={remove.isPending}
        error={remove.isError ? errorMessage(remove.error) : undefined}
        onConfirm={() => removing && remove.mutate(removing)}
        onClose={() => setRemoving(null)}
      />
    </>
  )
}
