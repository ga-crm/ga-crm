import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Brain, CalendarClock, MessagesSquare, Pencil, Plus, Trash2 } from 'lucide-react'
import { useState } from 'react'
import type { FormEvent } from 'react'
import { Alert, Badge, Button, Card, ConfirmDialog, Container, Dialog, DialogForm, Field, IconButton, PageHeader, Select, Spinner, Switch, Textarea } from '../components/ui'
import { formatDateTime, t } from '../i18n'
import { api, ApiError, errorMessage } from '../lib/api'
import { keys, queries } from '../lib/queries'
import { toast } from '../lib/toast'
import type { AiAutomations, AiMemory, AiMemoryKind } from '../lib/types'
import { useUrlState } from '../lib/useUrlState'

const KINDS: AiMemoryKind[] = ['PREFERENCE', 'STYLE', 'GOAL', 'HABIT']
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** One switch of the assistant's settings, with its hint under the label. */
function Setting({ label, hint, checked, disabled, onChange }: { label: string; hint: string; checked: boolean; disabled: boolean; onChange: (checked: boolean) => void }) {
  return (
    <label className="flex cursor-pointer items-start gap-3 py-3">
      <span className="min-w-0 flex-1">
        <span className="block text-link text-ink">{label}</span>
        <span className="block text-caption text-ink-meta">{hint}</span>
      </span>
      <Switch checked={checked} disabled={disabled} onChange={onChange} />
    </label>
  )
}

const AUTOMATIONS: (keyof AiAutomations)[] = ['morning', 'newLead', 'care', 'weekly']

/**
 * Slice 7f (decided 30/11/2026, Q-M5, Q-M6): the work the assistant does on its own, each off until
 * the person switches it on. Only for roles whose assistant reads CRM data.
 */
function AutomationSettings() {
  const queryClient = useQueryClient()
  const automations = useQuery(queries.aiAutomations())
  const save = useMutation({
    mutationFn: (body: Partial<AiAutomations>) => api.put('/ai/automations', body),
    onSuccess: async (_, body) => {
      await queryClient.invalidateQueries({ queryKey: queries.aiAutomations().queryKey })
      const [key, on] = Object.entries(body)[0] as [keyof AiAutomations, boolean]
      toast.success(on ? t('toast.aiAutomationOn', { name: t(`assistantSettings.auto.${key}`) }) : t('toast.aiAutomationOff', { name: t(`assistantSettings.auto.${key}`) }))
    },
    onError: (error) => toast.error(t('toast.aiPreferencesFailed'), errorMessage(error)),
  })
  return (
    <Card>
      <div className="flex items-center gap-3 border-b border-band px-4 py-3 md:px-6">
        <CalendarClock aria-hidden size={18} className="flex-none text-ink-meta" />
        <div className="min-w-0 flex-1">
          <h2 className="text-subhead font-medium text-ink">{t('assistantSettings.autoTitle')}</h2>
          <p className="text-caption text-ink-meta">{t('assistantSettings.autoHint')}</p>
        </div>
      </div>
      {automations.isPending && <Spinner />}
      {automations.isError && <Alert className="m-4">{errorMessage(automations.error)}</Alert>}
      {automations.data && (
        <div className="divide-y divide-band px-4 md:px-6">
          {AUTOMATIONS.map((key) => (
            <Setting key={key} label={t(`assistantSettings.auto.${key}`)} hint={t(`assistantSettings.auto.${key}.hint`)} checked={automations.data[key]} disabled={save.isPending} onChange={(checked) => save.mutate({ [key]: checked })} />
          ))}
        </div>
      )}
    </Card>
  )
}

/** Add or correct one memory (decided 30/11/2026: the user controls what the assistant keeps). */
function MemoryDialog({ memory, open, onClose }: { memory: AiMemory | null; open: boolean; onClose: () => void }) {
  const queryClient = useQueryClient()
  const [kind, setKind] = useState<AiMemoryKind>(memory?.kind ?? 'PREFERENCE')
  const [content, setContent] = useState(memory?.content ?? '')
  const [touched, setTouched] = useState(false)
  const text = content.trim()
  const invalid = text.length < 5 ? t('assistantSettings.memoryTooShort') : text.length > 300 ? t('validation.tooLong', { max: 300 }) : undefined
  const save = useMutation({
    mutationFn: () => (memory ? api.patch(`/ai/memories/${encodeURIComponent(memory.id)}`, { kind, content: text }) : api.post('/ai/memories', { kind, content: text })),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: queries.aiMemories().queryKey })
      toast.success(memory ? t('toast.aiMemoryUpdated') : t('toast.aiMemoryAdded'))
      onClose()
    },
  })
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setTouched(true)
    if (!invalid) save.mutate()
  }
  // The API's refusal belongs to the text field (rule: errors stay in the form)
  const apiError = save.error instanceof ApiError && save.error.code === 'ai_memory_unsafe' ? errorMessage(save.error) : undefined
  return (
    <Dialog open={open} onClose={onClose} title={memory ? t('assistantSettings.editMemory') : t('assistantSettings.addMemory')} description={t('assistantSettings.memoryDialogHint')}>
      <DialogForm onSubmit={submit} onCancel={onClose} submitLabel={t('common.save')} pending={save.isPending} error={save.error && !apiError ? errorMessage(save.error) : undefined}>
        <Field label={t('assistantSettings.kind')} htmlFor="memory-kind" required>
          <Select id="memory-kind" value={kind} onChange={(event) => setKind(event.target.value as AiMemoryKind)}>
            {KINDS.map((item) => (
              <option key={item} value={item}>
                {t(`assistantSettings.kind.${item}`)}
              </option>
            ))}
          </Select>
        </Field>
        <Field label={t('assistantSettings.content')} htmlFor="memory-content" required error={apiError ?? (touched ? invalid : undefined)}>
          <Textarea id="memory-content" rows={3} maxLength={300} value={content} placeholder={t('placeholder.aiMemory')} aria-invalid={!!(apiError ?? (touched && invalid))} onChange={(event) => setContent(event.target.value)} onBlur={() => setTouched(true)} />
        </Field>
      </DialogForm>
    </Dialog>
  )
}

/**
 * Decided 30/11/2026 (slice 7e, Q-M3): the person's own assistant settings, what it remembers about
 * them, and wiping their chat history. Nobody else sees this page's data, the GA director included.
 */
export function AssistantSettingsPage() {
  const queryClient = useQueryClient()
  const me = useQuery(queries.me())
  // Decided 30/11/2026: only the sales roles' assistant reads CRM data, so only they automate
  const salesRole = ['GAD', 'ADMIN', 'BM', 'UM', 'FC'].some((role) => me.data?.roles.includes(role as never))
  const url = useUrlState()
  const preferences = useQuery(queries.aiPreferences())
  const memories = useQuery(queries.aiMemories())
  const [confirm, setConfirm] = useState<{ kind: 'memory'; id: string } | { kind: 'memories' } | { kind: 'chats' } | null>(null)

  // The dialog lives in the URL: `memory=new` or the memory's id
  const editing = url.get('memory')
  const memory = UUID.test(editing) ? (memories.data?.items.find((item) => item.id === editing) ?? null) : null
  const dialogOpen = editing === 'new' || !!memory
  const closeDialog = () => url.set({ memory: null })

  const setPreference = useMutation({
    mutationFn: (body: { suggestions?: boolean; memory?: boolean }) => api.put('/ai/preferences', body),
    onSuccess: async (_, body) => {
      await queryClient.invalidateQueries({ queryKey: keys.ai })
      if (body.suggestions !== undefined) toast.success(body.suggestions ? t('toast.aiSuggestionsOn') : t('toast.aiSuggestionsOff'))
      if (body.memory !== undefined) toast.success(body.memory ? t('toast.aiLearningOn') : t('toast.aiLearningOff'))
    },
    onError: (error) => toast.error(t('toast.aiPreferencesFailed'), errorMessage(error)),
  })

  const remove = useMutation({
    mutationFn: async (target: NonNullable<typeof confirm>) => {
      if (target.kind === 'memory') await api.delete(`/ai/memories/${encodeURIComponent(target.id)}`)
      if (target.kind === 'memories') await api.delete('/ai/memories')
      if (target.kind === 'chats') await api.delete('/ai/conversations')
    },
    onSuccess: async (_, target) => {
      setConfirm(null)
      await queryClient.invalidateQueries({ queryKey: keys.ai })
      toast.success(target.kind === 'chats' ? t('toast.aiHistoryCleared') : target.kind === 'memories' ? t('toast.aiMemoriesCleared') : t('toast.aiMemoryDeleted'))
    },
  })

  const items = memories.data?.items ?? []
  const full = items.length >= (memories.data?.max ?? 50)

  return (
    <>
      <PageHeader title={t('settings.assistant')} subtitle={t('assistantSettings.subtitle')} />
      <Container className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto pb-6 [&>*]:flex-none">
        {(preferences.isPending || memories.isPending) && <Spinner />}
        {preferences.isError && <Alert>{errorMessage(preferences.error)}</Alert>}
        {preferences.data && (
          <Card>
            <div className="divide-y divide-band px-4 md:px-6">
              <Setting label={t('assistant.suggestionsSetting')} hint={t('assistant.suggestionsSettingHint')} checked={preferences.data.suggestions} disabled={setPreference.isPending} onChange={(checked) => setPreference.mutate({ suggestions: checked })} />
              <Setting label={t('assistantSettings.learning')} hint={t('assistantSettings.learningHint')} checked={preferences.data.memory} disabled={setPreference.isPending} onChange={(checked) => setPreference.mutate({ memory: checked })} />
            </div>
          </Card>
        )}

        {salesRole && <AutomationSettings />}

        {memories.isError && <Alert>{errorMessage(memories.error)}</Alert>}
        {memories.data && (
          <Card>
            <div className="flex flex-wrap items-center gap-3 border-b border-band px-4 py-3 md:px-6">
              <Brain aria-hidden size={18} className="flex-none text-ink-meta" />
              <div className="min-w-0 flex-1">
                <h2 className="text-subhead font-medium text-ink">{t('assistantSettings.memoriesTitle')}</h2>
                <p className="text-caption text-ink-meta">{t('assistantSettings.memoriesHint', { count: items.length, max: memories.data.max })}</p>
              </div>
              <Button variant="secondary" disabled={full} onClick={() => url.set({ memory: 'new' }, { push: true })}>
                <Plus aria-hidden size={16} />
                {t('assistantSettings.addMemory')}
              </Button>
            </div>
            {items.length === 0 ? (
              <p className="m-4 rounded-lg bg-chrome p-8 text-center text-link text-ink-list md:m-6">{memories.data.learning ? t('assistantSettings.memoriesEmpty') : t('assistantSettings.memoriesEmptyOff')}</p>
            ) : (
              <ul className="divide-y divide-band px-4 md:px-6">
                {items.map((item) => (
                  <li key={item.id} className="flex items-start gap-3 py-3">
                    <div className="min-w-0 flex-1">
                      <p className="text-link break-words text-ink-body">{item.content}</p>
                      <div className="mt-1 flex flex-wrap items-center gap-2 text-caption text-ink-meta">
                        <Badge tone="muted" icon={null}>
                          {t(`assistantSettings.kind.${item.kind}`)}
                        </Badge>
                        <span>{item.source === 'AI' ? t('assistantSettings.sourceAi') : t('assistantSettings.sourceUser')}</span>
                        <span aria-hidden>·</span>
                        <span>{formatDateTime(item.updatedAt)}</span>
                      </div>
                    </div>
                    <IconButton label={t('assistantSettings.editMemory')} tone="neutral" onClick={() => url.set({ memory: item.id }, { push: true })}>
                      <Pencil aria-hidden size={16} />
                    </IconButton>
                    <IconButton label={t('assistantSettings.deleteMemory')} tone="neutral" onClick={() => setConfirm({ kind: 'memory', id: item.id })}>
                      <Trash2 aria-hidden size={16} />
                    </IconButton>
                  </li>
                ))}
              </ul>
            )}
            {items.length > 0 && (
              <div className="border-t border-band px-4 py-3 md:px-6">
                <Button variant="danger" onClick={() => setConfirm({ kind: 'memories' })}>
                  {t('assistantSettings.clearMemories')}
                </Button>
              </div>
            )}
          </Card>
        )}

        <Card>
          <div className="flex flex-wrap items-center gap-3 px-4 py-3 md:px-6">
            <MessagesSquare aria-hidden size={18} className="flex-none text-ink-meta" />
            <div className="min-w-0 flex-1">
              <h2 className="text-subhead font-medium text-ink">{t('assistantSettings.historyTitle')}</h2>
              <p className="text-caption text-ink-meta">{t('assistantSettings.historyHint')}</p>
            </div>
            <Button variant="danger" onClick={() => setConfirm({ kind: 'chats' })}>
              {t('assistant.clearHistory')}
            </Button>
          </div>
        </Card>
      </Container>

      {/* Keyed by the memory, so the form starts from it each time it opens */}
      <MemoryDialog key={memory?.id ?? editing} memory={memory} open={dialogOpen} onClose={closeDialog} />
      <ConfirmDialog
        message={confirm ? (confirm.kind === 'chats' ? t('assistant.confirmClear') : confirm.kind === 'memories' ? t('assistantSettings.confirmClearMemories') : t('assistantSettings.confirmDeleteMemory')) : null}
        danger
        pending={remove.isPending}
        error={remove.error ? errorMessage(remove.error) : undefined}
        onConfirm={() => confirm && remove.mutate(confirm)}
        onClose={() => {
          setConfirm(null)
          remove.reset()
        }}
      />
    </>
  )
}
