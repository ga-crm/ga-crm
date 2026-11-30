import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowUp, CornerDownRight, Eye, History, LoaderCircle, MessageSquare, MessageSquarePlus, Sparkles, Square, ThumbsDown, ThumbsUp, Trash2, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useLocation } from 'react-router-dom'
import type { KeyboardEvent, ReactNode } from 'react'
import Markdown from 'react-markdown'
import { Sheet, SheetContent, SheetDescription, SheetTitle } from '@/components/shadcn/sheet'
import { formatDateTime, t, tDynamic } from '../i18n'
import { api, ApiError, errorMessage } from '../lib/api'
import { screenContext, streamAiAnswer, withNames } from '../lib/aiStream'
import type { AiContext, AiSuggestion } from '../lib/aiStream'
import { quickPrompts } from '../lib/aiQuickPrompts'
import { keys, queries } from '../lib/queries'
import { toast } from '../lib/toast'
import type { AiConversationDetail, AiConversationItem, AiMessage, Me } from '../lib/types'
import { useUrlState } from '../lib/useUrlState'
import { cn } from '../lib/utils'
import { Alert, Button, ConfirmDialog, IconButton, Spinner, Switch, Textarea } from './ui'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
/** Section 17.13: a question is 1-4000 characters. */
const MAX_QUESTION = 4000

/** Short markdown only (section 14.5 rule 1); no links, images or raw HTML. */
const ALLOWED = ['p', 'strong', 'em', 'ul', 'ol', 'li', 'h1', 'h2', 'h3', 'h4', 'code', 'pre', 'blockquote', 'br', 'hr']

/** Fades and colour changes everywhere in the drawer (design rules: 200 ms ease-out). */
const MOTION = 'transition-colors duration-200 ease-out motion-reduce:transition-none'

/** The assistant's face: the header, the empty state and every answer wear it. */
function AssistantAvatar({ size = 'sm' }: { size?: 'sm' | 'md' | 'lg' }) {
  const box = { sm: 'size-7', md: 'size-9', lg: 'size-14' }[size]
  const icon = { sm: 14, md: 18, lg: 26 }[size]
  return (
    <span aria-hidden className={cn('flex flex-none items-center justify-center rounded-full bg-hero text-on-hero', box)}>
      <Sparkles size={icon} />
    </span>
  )
}

function Answer({ text, names }: { text: string; names: Record<string, string> }) {
  return (
    <div className="space-y-3 text-link break-words text-ink-body md:text-[15px] md:leading-6 [&_blockquote]:border-l-2 [&_blockquote]:border-band [&_blockquote]:pl-3 [&_blockquote]:text-ink-list [&_code]:rounded-sm [&_code]:bg-chrome [&_code]:px-1 [&_code]:text-[0.9em] [&_h1]:text-nav [&_h1]:font-semibold [&_h1]:text-ink [&_h2]:text-nav [&_h2]:font-semibold [&_h2]:text-ink [&_h3]:font-semibold [&_h3]:text-ink [&_h4]:font-medium [&_h4]:text-ink [&_hr]:border-band [&_li]:pl-0.5 [&_ol]:list-decimal [&_ol]:space-y-1.5 [&_ol]:pl-5 [&_pre]:overflow-x-auto [&_pre]:rounded-md [&_pre]:bg-chrome [&_pre]:p-3 [&_pre_code]:bg-transparent [&_pre_code]:p-0 [&_strong]:font-semibold [&_strong]:text-ink [&_ul]:list-disc [&_ul]:space-y-1.5 [&_ul]:pl-5 [&_ul]:marker:text-ink-meta">
      <Markdown allowedElements={ALLOWED} unwrapDisallowed skipHtml>
        {withNames(text, names)}
      </Markdown>
    </div>
  )
}

/** AI-8: "{task} · {model}" under an answer. */
function AnswerMeta({ task, model }: { task: string | null; model: string | null }) {
  const parts = [task ? tDynamic(`assistant.task.${task}`, task) : null, model].filter(Boolean)
  return parts.length > 0 ? <p className="min-w-0 text-[12px] leading-5 text-ink-meta">{parts.join(' · ')}</p> : null
}

/** The person's own question: a pale bubble on the right, as in the team chat. */
function UserBubble({ text }: { text: string }) {
  return (
    <div className="flex justify-end pl-10">
      <p className="max-w-full rounded-lg rounded-br-sm bg-band-blue px-3.5 py-2.5 text-link break-words whitespace-pre-wrap text-ink-body md:text-[15px] md:leading-6">
        <span className="sr-only">{t('assistant.youSaid')} </span>
        {text}
      </p>
    </div>
  )
}

/** An answer: the assistant's avatar on the left, the text without a bubble, then its meta line. */
function AssistantTurn({ children }: { children: ReactNode }) {
  return (
    <div className="flex gap-3">
      <AssistantAvatar />
      <div className="flex min-w-0 flex-1 flex-col gap-2 pt-0.5">
        <span className="sr-only">{t('assistant.assistantSaid')}</span>
        {children}
      </div>
    </div>
  )
}

/** AI-8: what the assistant is doing right now ("Đang xem danh sách lead…"). */
function WorkingLine({ text }: { text: string }) {
  return (
    <p role="status" className="flex items-center gap-2 text-caption text-ink-meta">
      <LoaderCircle aria-hidden size={15} className="flex-none animate-spin motion-reduce:animate-none" />
      {text}
    </p>
  )
}

const FEEDBACK_REASONS = ['WRONG', 'NOT_HELPFUL', 'TOO_LONG', 'OTHER'] as const

/** Slice 7b-4: 👍 / 👎 under an answer; 👎 asks why from a short list (never free text). */
function Feedback({ conversationId, message }: { conversationId: string; message: AiMessage }) {
  const queryClient = useQueryClient()
  const [asking, setAsking] = useState(false)
  const save = useMutation({
    mutationFn: (body: { value: 'UP' | 'DOWN' | null; reason?: string }) => api.put(`/ai/conversations/${encodeURIComponent(conversationId)}/messages/${encodeURIComponent(message.id)}/feedback`, body),
    onSuccess: async (_, body) => {
      setAsking(false)
      await queryClient.invalidateQueries({ queryKey: queries.aiConversation(conversationId).queryKey })
      if (body.value) toast.success(t('toast.aiFeedbackSaved'))
    },
    onError: (error) => toast.error(t('toast.aiFeedbackFailed'), errorMessage(error)),
  })
  const toggle = (value: 'UP' | 'DOWN') => {
    if (message.feedback === value) save.mutate({ value: null })
    else if (value === 'DOWN') setAsking((open) => !open)
    else save.mutate({ value: 'UP' })
  }
  return (
    <>
      <div className="-ml-2 flex items-center">
        <IconButton label={t('assistant.feedbackUp')} tone="neutral" aria-pressed={message.feedback === 'UP'} disabled={save.isPending} onClick={() => toggle('UP')} className={cn('md:size-8', message.feedback === 'UP' && 'text-primary hover:text-primary')}>
          <ThumbsUp aria-hidden size={15} />
        </IconButton>
        <IconButton label={t('assistant.feedbackDown')} tone="neutral" aria-pressed={message.feedback === 'DOWN'} aria-expanded={asking} disabled={save.isPending} onClick={() => toggle('DOWN')} className={cn('md:size-8', (message.feedback === 'DOWN' || asking) && 'text-primary hover:text-primary')}>
          <ThumbsDown aria-hidden size={15} />
        </IconButton>
      </div>
      {asking && (
        <div role="group" aria-label={t('assistant.feedbackWhy')} className="basis-full rounded-lg border border-band p-3">
          <p className="mb-2 text-caption font-medium text-ink">{t('assistant.feedbackWhy')}</p>
          <div className="flex flex-wrap gap-2">
            {FEEDBACK_REASONS.map((reason) => (
              <button key={reason} type="button" disabled={save.isPending} onClick={() => save.mutate({ value: 'DOWN', reason })} className={cn('min-h-11 cursor-pointer rounded-md border border-band px-3 text-caption text-ink-body hover:border-primary/60 hover:bg-band-blue disabled:cursor-not-allowed disabled:opacity-50 md:min-h-8', MOTION)}>
                {t(`assistant.feedbackReason.${reason}`)}
              </button>
            ))}
          </div>
        </div>
      )}
    </>
  )
}

type Question = { label: string; text: string; task?: string }

/** AI-1: the quick questions offered before the first one, a card per question. */
function QuickQuestions({ items, onAsk }: { items: Question[]; onAsk: (text: string, task?: string) => void }) {
  if (items.length === 0) return null
  return (
    <div className="flex flex-col gap-2">
      <p className="text-caption font-medium text-ink-meta">{t('assistant.quickTitle')}</p>
      {items.map((item) => (
        <button key={item.text} type="button" onClick={() => onAsk(item.text, item.task)} className={cn('group flex min-h-11 cursor-pointer items-center gap-3 rounded-lg border border-band bg-canvas px-3 py-2.5 text-left text-caption text-ink-body hover:border-primary/60 hover:bg-band-blue', MOTION)}>
          <MessageSquare aria-hidden size={16} className={cn('flex-none text-ink-meta group-hover:text-primary', MOTION)} />
          <span className="min-w-0 flex-1">{item.label}</span>
        </button>
      ))}
    </div>
  )
}

/** Decided 30/11/2026: up to three next questions after the last answer, set under it. */
function NextQuestions({ items, onAsk }: { items: Question[]; onAsk: (text: string, task?: string) => void }) {
  if (items.length === 0) return null
  return (
    <div className="flex flex-col gap-2 pl-10">
      <p className="text-caption font-medium text-ink-meta">{t('assistant.suggestionsTitle')}</p>
      {items.map((item) => (
        <button key={item.text} type="button" onClick={() => onAsk(item.text, item.task)} className={cn('group flex min-h-11 cursor-pointer items-start gap-2 self-start rounded-md border border-band px-3 py-2 text-left text-caption text-ink-body hover:border-primary/60 hover:bg-band-blue md:min-h-9 md:py-1.5', MOTION)}>
          <CornerDownRight aria-hidden size={14} className={cn('mt-[3px] flex-none text-ink-meta group-hover:text-primary', MOTION)} />
          <span className="min-w-0">{item.label}</span>
        </button>
      ))}
    </div>
  )
}

/** Before the first question: who the assistant is, what it can do, and the quick questions. */
function Welcome({ quick, onAsk }: { quick: Question[]; onAsk: (text: string, task?: string) => void }) {
  return (
    <div className="flex flex-col gap-6 pt-2">
      <div className="flex flex-col items-center gap-3 px-2 text-center">
        <AssistantAvatar size="lg" />
        <h2 className="text-subhead text-ink">{t('assistant.greeting')}</h2>
        <p className="max-w-sm text-caption text-ink-list">{t('assistant.empty')}</p>
      </div>
      <QuickQuestions items={quick} onAsk={onAsk} />
    </div>
  )
}

/**
 * The question box, laid out like the input of other chat apps: one rounded frame that grows with
 * the question (up to about six lines), and inside it what the assistant is looking at (AI-8) and
 * the send / stop button. Decided 30/11/2026 (owner): no note lines above or below it.
 */
function Composer({ draft, onDraft, onKeyDown, onSubmit, onStop, streaming, disabled, context }: { draft: string; onDraft: (value: string) => void; onKeyDown: (event: KeyboardEvent<HTMLTextAreaElement>) => void; onSubmit: () => void; onStop: () => void; streaming: boolean; disabled: boolean; context: AiContext }) {
  const box = useRef<HTMLTextAreaElement>(null)
  // Grow with the question, and shrink back once it is sent
  const fit = () => {
    const element = box.current
    if (!element) return
    element.style.height = 'auto'
    element.style.height = `${Math.min(element.scrollHeight, 160)}px`
  }
  useEffect(() => {
    fit()
  }, [draft])
  // A narrower drawer (phone turned, window resized) wraps the question onto more lines
  useEffect(() => {
    const element = box.current
    if (!element) return
    const last = { width: element.clientWidth }
    const observer = new ResizeObserver(() => {
      if (element.clientWidth === last.width) return
      last.width = element.clientWidth
      fit()
    })
    observer.observe(element)
    return () => {
      observer.disconnect()
    }
  }, [])
  const viewing = t('assistant.viewing', { screen: t(`assistant.context.${context}`) })
  return (
    <form
      className="flex-none bg-canvas px-3 pt-1 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:px-4"
      onSubmit={(event) => {
        event.preventDefault()
        onSubmit()
      }}
    >
      <div
        className={cn(
          'rounded-lg border border-ink/15 bg-canvas outline-2 outline-solid outline-transparent transition-[border-color,outline-color] duration-200 ease-out hover:border-primary/70 has-[textarea:focus]:border-primary has-[textarea:focus]:outline-primary/10 motion-reduce:transition-none',
          disabled && 'bg-ink/4 hover:border-ink/15',
        )}
      >
        <Textarea
          ref={box}
          value={draft}
          onChange={(event) => onDraft(event.target.value)}
          onKeyDown={onKeyDown}
          rows={1}
          maxLength={MAX_QUESTION}
          placeholder={t('placeholder.aiQuestion')}
          aria-label={t('assistant.question')}
          disabled={disabled}
          className="block max-h-40 min-h-11 resize-none overflow-y-auto rounded-lg border-0 bg-transparent px-3.5 pt-3 pb-1 outline-0 hover:not-focus-visible:border-0 focus-visible:outline-0 disabled:bg-transparent md:min-h-10"
        />
        <div className="flex items-center gap-2 py-2 pr-2 pl-3">
          {/* AI-8: what the assistant is looking at, as a chip of the question */}
          <span title={viewing} className="flex min-w-0 items-center gap-1.5 rounded-sm bg-chrome px-2 py-1 text-[12px] leading-4 text-ink-meta">
            <Eye aria-hidden size={13} className="flex-none" />
            <span className="sr-only">{viewing}</span>
            <span aria-hidden className="truncate first-letter:uppercase">{t(`assistant.context.${context}`)}</span>
          </span>
          <span className="flex-1" />
          {streaming ? (
            <Button variant="secondary" aria-label={t('assistant.stop')} title={t('assistant.stop')} onClick={onStop}>
              <Square aria-hidden size={14} className="fill-current" />
            </Button>
          ) : (
            <Button type="submit" aria-label={t('assistant.send')} title={t('assistant.send')} disabled={disabled || !draft.trim()}>
              <ArrowUp aria-hidden size={18} />
            </Button>
          )}
        </div>
      </div>
    </form>
  )
}

interface Turn {
  question: string
  answer: string
  streaming: boolean
  error: string | null
  /** AI-8: the tool being used right now ("Đang xem danh sách lead…"). */
  status: string | null
  task: string | null
  model: string | null
}

/** The drawer's content: one conversation, or the list of earlier ones. */
function AssistantPanel({ conversationId, context, contextRef, roles, onOpen, onClose }: { conversationId: string | null; context: AiContext; contextRef: string | null; roles: readonly string[]; onOpen: (id: string | null) => void; onClose: () => void }) {
  const queryClient = useQueryClient()
  const agents = useQuery(queries.aiAgents())
  const detail = useQuery({ ...queries.aiConversation(conversationId ?? ''), enabled: !!conversationId })
  const [showHistory, setShowHistory] = useState(false)
  const [draft, setDraft] = useState('')
  const [turn, setTurn] = useState<Turn | null>(null)
  // Decided 30/11/2026: the next questions offered after the last answer
  const [suggestions, setSuggestions] = useState<AiSuggestion[]>([])
  const [confirm, setConfirm] = useState<{ kind: 'one'; id: string } | { kind: 'all' } | null>(null)
  const stopper = useRef<AbortController | null>(null)
  const bottom = useRef<HTMLDivElement>(null)

  // A conversation that no longer exists (deleted, someone else's link) starts a new one
  const missing = detail.error instanceof ApiError && detail.error.status === 404
  useEffect(() => {
    if (missing) onOpen(null)
  }, [missing, onOpen])

  // Follow the answer as it grows
  const answerLength = turn?.answer.length ?? 0
  const messageCount = detail.data?.messages.length ?? 0
  useEffect(() => {
    bottom.current?.scrollIntoView({ block: 'end' })
  }, [answerLength, messageCount, showHistory])

  // Stop the answer when the drawer closes
  useEffect(
    () => () => {
      stopper.current?.abort()
    },
    [],
  )

  const remove = useMutation({
    mutationFn: async (target: { kind: 'one'; id: string } | { kind: 'all' }) => {
      if (target.kind === 'all') await api.delete('/ai/conversations')
      else await api.delete(`/ai/conversations/${encodeURIComponent(target.id)}`)
    },
    onSuccess: async (_, target) => {
      setConfirm(null)
      if (target.kind === 'all' || target.id === conversationId) onOpen(null)
      await queryClient.invalidateQueries({ queryKey: keys.ai })
      toast.success(target.kind === 'all' ? t('toast.aiHistoryCleared') : t('toast.aiConversationDeleted'))
    },
  })

  const ask = async (question: string, task?: string) => {
    const text = question.trim()
    if (!text || turn?.streaming) return
    setDraft('')
    setSuggestions([])
    setShowHistory(false)
    setTurn({ question: text, answer: '', streaming: true, error: null, status: null, task: null, model: null })
    const stop = new AbortController()
    stopper.current = stop
    try {
      let id = conversationId
      if (!id) {
        id = (await api.post<{ id: string }>('/ai/conversations', { agentId: 'ASSISTANT', context, contextRef: contextRef ?? undefined })).id
        onOpen(id)
      }
      await streamAiAnswer(id, text, stop.signal, (event) => {
        if (event.event === 'meta') setTurn((current) => current && { ...current, task: event.data.task, model: event.data.model })
        if (event.event === 'tool') setTurn((current) => current && { ...current, status: tDynamic(`assistant.tool.${event.data.name}`, t('assistant.thinking')) })
        if (event.event === 'delta') setTurn((current) => current && { ...current, status: null, answer: current.answer + event.data.text })
        if (event.event === 'error') setTurn((current) => current && { ...current, error: event.data.error })
        if (event.event === 'suggestions') setSuggestions(event.data.items)
      }, task)
      await queryClient.invalidateQueries({ queryKey: keys.ai })
      // The saved conversation now holds the question and the answer. An answer cut off by an
      // error is saved too, so only the error is left to say.
      setTurn((current) => {
        if (current?.error && !current.answer) return { ...current, streaming: false }
        if (current?.error) toast.error(t('toast.aiAnswerFailed'), errorMessage(new ApiError(0, current.error)))
        return null
      })
    } catch (error) {
      setTurn((current) => current && { ...current, streaming: false, error: error instanceof ApiError ? error.code : 'network' })
    } finally {
      stopper.current = null
    }
  }

  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    // Enter sends, Shift + Enter breaks the line
    if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault()
      void ask(draft)
    }
  }

  const names: AiConversationDetail['names'] = detail.data?.names ?? {}
  const messages = detail.data?.messages ?? []
  // AI-8: while a question is being answered it shows once, from this screen, not the saved copy
  const saved = turn ? messages.filter((message, index) => !(index >= messages.length - 1 && message.role === 'USER' && message.content === turn.question)) : messages
  const disabled = agents.data?.enabled === false
  const empty = !conversationId && !turn
  // AI-1: the GA's own quick questions when it wrote some, the defaults for the role and screen otherwise
  const own = agents.data?.items[0]?.quickPrompts ?? []
  const quick = own.length > 0 ? own : quickPrompts(context, roles).map((item) => ({ label: t(`assistant.quick.${item.key}`), text: t(`assistant.quick.${item.key}`), task: item.task }))
  // The header's second line: the open conversation, a new one, or the history list
  const conversationTitle = detail.data?.conversation.title ? withNames(detail.data.conversation.title, names) : null
  const subtitle = showHistory ? t('assistant.history') : (conversationTitle ?? t('assistant.newConversation'))
  const onAsk = (text: string, task?: string) => void ask(text, task)

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <header className="flex flex-none items-center gap-3 border-b border-band bg-chrome py-2.5 pr-2 pl-4">
        <AssistantAvatar size="md" />
        <div className="min-w-0 flex-1">
          <SheetTitle className="truncate text-nav font-semibold text-ink">{t('assistant.title')}</SheetTitle>
          <p className="truncate text-caption text-ink-meta">{subtitle}</p>
        </div>
        <div className="flex flex-none items-center">
          <IconButton label={t('assistant.history')} tone="neutral" aria-pressed={showHistory} onClick={() => setShowHistory((value) => !value)} className={cn(showHistory && 'bg-band text-ink')}>
            <History aria-hidden size={18} />
          </IconButton>
          <IconButton
            label={t('assistant.newConversation')}
            tone="neutral"
            disabled={turn?.streaming}
            onClick={() => {
              setTurn(null)
              setSuggestions([])
              setShowHistory(false)
              onOpen(null)
            }}
          >
            <MessageSquarePlus aria-hidden size={18} />
          </IconButton>
          <IconButton label={t('common.close')} tone="neutral" onClick={onClose}>
            <X aria-hidden size={18} />
          </IconButton>
        </div>
      </header>
      <SheetDescription className="sr-only">{t('assistant.description')}</SheetDescription>

      <div className="min-h-0 flex-1 overflow-x-hidden overflow-y-auto overscroll-contain px-4 py-5">
        {showHistory ? (
          <PastConversations context={context} contextRef={contextRef} current={conversationId} onPick={(id) => { setTurn(null); setSuggestions([]); setShowHistory(false); onOpen(id) }} onDelete={(id) => setConfirm({ kind: 'one', id })} onDeleteAll={() => setConfirm({ kind: 'all' })} />
        ) : (
          <div className="flex flex-col gap-6">
            {agents.isPending && <Spinner />}
            {disabled && <Alert>{t('errors.ai_disabled')}</Alert>}
            {empty && !disabled && agents.data && <Welcome quick={quick} onAsk={onAsk} />}
            {conversationId && detail.isPending && <Spinner />}
            {detail.isError && !missing && <Alert>{errorMessage(detail.error)}</Alert>}
            {saved.map((message) =>
              message.role === 'USER' ? (
                <UserBubble key={message.id} text={message.content} />
              ) : (
                <AssistantTurn key={message.id}>
                  <Answer text={message.content} names={names} />
                  <div className="flex flex-wrap items-center gap-x-3">
                    {conversationId && <Feedback conversationId={conversationId} message={message} />}
                    <AnswerMeta task={message.task} model={message.model} />
                  </div>
                </AssistantTurn>
              ),
            )}
            {turn && (
              <>
                <UserBubble text={turn.question} />
                <AssistantTurn>
                  {turn.answer && <Answer text={turn.answer} names={names} />}
                  {turn.streaming && (turn.status || !turn.answer) && <WorkingLine text={turn.status ?? t('assistant.thinking')} />}
                  {!turn.streaming && turn.answer && <AnswerMeta task={turn.task} model={turn.model} />}
                  {turn.error && <Alert>{errorMessage(new ApiError(0, turn.error))}</Alert>}
                </AssistantTurn>
              </>
            )}
            {!turn?.streaming && !empty && <NextQuestions items={suggestions.map((item) => ({ ...item, label: withNames(item.label, names) }))} onAsk={onAsk} />}
            <div ref={bottom} />
          </div>
        )}
      </div>

      <Composer
        draft={draft}
        onDraft={setDraft}
        onKeyDown={onKeyDown}
        onSubmit={() => void ask(draft)}
        onStop={() => stopper.current?.abort()}
        streaming={!!turn?.streaming}
        disabled={disabled}
        context={context}
      />

      <ConfirmDialog
        message={confirm ? (confirm.kind === 'all' ? t('assistant.confirmClear') : t('assistant.confirmDelete')) : null}
        danger
        pending={remove.isPending}
        error={remove.error ? errorMessage(remove.error) : undefined}
        onConfirm={() => confirm && remove.mutate(confirm)}
        onClose={() => {
          setConfirm(null)
          remove.reset()
        }}
      />
    </div>
  )
}

/** AI-8: "Trò chuyện trước", newest first. */
function PastConversations({ context, contextRef, current, onPick, onDelete, onDeleteAll }: { context: AiContext; contextRef: string | null; current: string | null; onPick: (id: string) => void; onDelete: (id: string) => void; onDeleteAll: () => void }) {
  const list = useQuery(queries.aiConversations(context, contextRef))
  return (
    <div className="flex flex-col gap-5">
      <SuggestionsSetting />
      {list.isPending ? <Spinner /> : list.isError ? <Alert>{errorMessage(list.error)}</Alert> : <ConversationList items={list.data.items} current={current} onPick={onPick} onDelete={onDelete} onDeleteAll={onDeleteAll} />}
    </div>
  )
}

/** Decided 30/11/2026: each person turns next-question suggestions on or off. */
function SuggestionsSetting() {
  const queryClient = useQueryClient()
  const preferences = useQuery(queries.aiPreferences())
  const save = useMutation({
    mutationFn: (suggestions: boolean) => api.put('/ai/preferences', { suggestions }),
    onSuccess: async (_, suggestions) => {
      await queryClient.invalidateQueries({ queryKey: queries.aiPreferences().queryKey })
      toast.success(suggestions ? t('toast.aiSuggestionsOn') : t('toast.aiSuggestionsOff'))
    },
    onError: (error) => toast.error(t('toast.aiPreferencesFailed'), errorMessage(error)),
  })
  return (
    <label className="flex cursor-pointer items-center gap-3 rounded-lg border border-band px-3.5 py-3">
      <span className="min-w-0 flex-1">
        <span className="block text-caption font-medium text-ink">{t('assistant.suggestionsSetting')}</span>
        <span className="block text-caption text-ink-meta">{t('assistant.suggestionsSettingHint')}</span>
      </span>
      <Switch checked={preferences.data?.suggestions ?? true} disabled={!preferences.data || save.isPending} onChange={(checked) => save.mutate(checked)} />
    </label>
  )
}

function HistoryEmpty() {
  return (
    <div className="flex flex-col items-center gap-3 rounded-lg bg-chrome px-6 py-8 text-center">
      <History aria-hidden size={24} className="text-ink-meta" />
      <p className="text-caption text-ink-list">{t('assistant.historyEmpty')}</p>
    </div>
  )
}

function ConversationList({ items: all, current, onPick, onDelete, onDeleteAll }: { items: AiConversationItem[]; current: string | null; onPick: (id: string) => void; onDelete: (id: string) => void; onDeleteAll: () => void }) {
  const items = all.filter((item) => item.title)
  if (items.length === 0) return <HistoryEmpty />
  return (
    <div className="flex flex-col gap-2">
      <p className="text-caption font-medium text-ink-meta">{t('assistant.history')}</p>
      <ul className="flex flex-col gap-0.5">
        {items.map((item) => {
          const active = item.id === current
          return (
            <li key={item.id} className={cn('flex items-center gap-1 rounded-md pr-1 hover:bg-chrome', MOTION, active && 'bg-band-blue hover:bg-band-blue')}>
              <button type="button" aria-current={active || undefined} onClick={() => onPick(item.id)} className="flex min-h-11 min-w-0 flex-1 cursor-pointer items-start gap-3 rounded-md px-3 py-2 text-left">
                <MessageSquare aria-hidden size={16} className={cn('mt-[3px] flex-none', active ? 'text-primary' : 'text-ink-meta')} />
                <span className="min-w-0 flex-1">
                  <span className={cn('block truncate text-caption text-ink', active && 'font-medium')}>{item.title}</span>
                  <span className="block text-[12px] leading-5 text-ink-meta tabular-nums">{formatDateTime(item.updatedAt)}</span>
                </span>
              </button>
              <IconButton label={t('assistant.deleteConversation')} tone="neutral" onClick={() => onDelete(item.id)} className="md:size-8">
                <Trash2 aria-hidden size={15} />
              </IconButton>
            </li>
          )
        })}
      </ul>
      <Button variant="danger" onClick={onDeleteAll} className="mt-3 self-start">
        <Trash2 aria-hidden size={15} />
        {t('assistant.clearHistory')}
      </Button>
    </div>
  )
}

/**
 * AI-3, AI-8: the assistant, opened from the header on every page for people with `ai.use`.
 * Which conversation is open lives in the URL (`?ai=new` or `?ai=<id>`), so a reload keeps it.
 */
export function AiAssistant({ me }: { me: Me }) {
  const url = useUrlState()
  const { pathname } = useLocation()
  // AI-4: the screen decides what the assistant looks at
  const screen = screenContext(pathname, me.roles)
  const value = url.get('ai')
  const open = value !== ''
  const conversationId = UUID.test(value) ? value : null

  return (
    <>
      {/* Decided 30/11/2026 (owner): a round chat bubble fixed at the bottom right of every page;
          a flat fill with a border, no shadow (design rules). It sits above the pagination row of the
          lists, whose last button would be under it otherwise. Hidden while the drawer is open. */}
      <button
        type="button"
        onClick={() => url.set({ ai: 'new' }, { push: true })}
        aria-label={t('assistant.open')}
        title={t('assistant.open')}
        className={cn(
          'fixed right-4 bottom-20 z-40 flex size-14 cursor-pointer items-center justify-center rounded-full border-2 border-canvas bg-primary text-on-primary transition-[transform,background-color,opacity] duration-200 ease-out hover:scale-105 hover:bg-primary-deep focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:outline-none motion-reduce:transition-none md:right-6',
          open && 'pointer-events-none opacity-0',
        )}
      >
        <Sparkles aria-hidden size={24} />
      </button>
      <Sheet open={open} onOpenChange={(next) => !next && url.set({ ai: null })}>
        <SheetContent
          side="right"
          showCloseButton={false}
          // Decided 01/12/2026 (owner): from 640 px it is a chat window anchored 16 px from the bottom right,
          // rounded and framed like the notification panel (SidePanel), at most 720 px high so it does not
          // run the full height of the screen; phones keep the whole screen
          className="w-full gap-0 overflow-hidden border-band bg-canvas p-0 data-[state=closed]:duration-200 data-[state=open]:duration-200 data-[state=open]:ease-out motion-reduce:animate-none sm:top-auto sm:right-4 sm:bottom-4 sm:h-[min(720px,calc(100dvh-2rem))] sm:max-w-[480px] sm:rounded-lg sm:border"
          // Focus the drawer itself: a header button would pop its tooltip, the field the phone keyboard
          onOpenAutoFocus={(event) => {
            event.preventDefault()
            if (event.currentTarget instanceof HTMLElement) event.currentTarget.focus()
          }}
        >
          {open && <AssistantPanel conversationId={conversationId} context={screen.context} contextRef={screen.ref} roles={me.roles} onOpen={(id) => url.set({ ai: id ?? 'new' })} onClose={() => url.set({ ai: null })} />}
        </SheetContent>
      </Sheet>
    </>
  )
}
