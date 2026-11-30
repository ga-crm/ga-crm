import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowUp, BookOpen, ChartColumn, ChevronRight, CornerDownRight, Eye, History, ListChecks, LoaderCircle, MessageSquare, MessageSquarePlus, PenLine, Search, Sparkles, Square, ThumbsDown, ThumbsUp, Trash2, X } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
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

/** The assistant's face: the header and every answer wear it. On the brand band it is a pale ring. */
function AssistantAvatar({ size = 'sm', onHero = false }: { size?: 'sm' | 'md'; onHero?: boolean }) {
  return (
    <span aria-hidden className={cn('flex flex-none items-center justify-center rounded-full', size === 'md' ? 'size-10' : 'size-8', onHero ? 'border border-on-hero/30 bg-on-hero/15 text-on-hero' : 'bg-hero text-on-hero')}>
      <Sparkles size={size === 'md' ? 19 : 15} />
    </span>
  )
}

/** Two soft rings on the brand band, as on the home page's welcome panel; drawn shapes, no shadow. */
function HeroRings() {
  return (
    <>
      <span aria-hidden className="pointer-events-none absolute -top-20 -right-14 size-52 rounded-full border-[32px] border-on-hero/5" />
      <span aria-hidden className="pointer-events-none absolute -bottom-24 right-28 size-40 rounded-full border-[22px] border-on-hero/5" />
    </>
  )
}

/** An icon per task (AI-10), so the quick questions read at a glance. */
const TASK_ICONS: Record<string, LucideIcon> = { LOOKUP: Search, KNOWLEDGE: BookOpen, ANALYSIS: ChartColumn, PLANNING: ListChecks, CREATIVE: PenLine }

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

/** The person's own question: a bubble in the brand colour on the right. */
function UserBubble({ text }: { text: string }) {
  return (
    <div className="flex justify-end pl-11">
      <p className="max-w-full rounded-lg rounded-br-sm bg-hero px-4 py-2.5 text-link break-words whitespace-pre-wrap text-on-hero md:text-[15px] md:leading-6">
        <span className="sr-only">{t('assistant.youSaid')} </span>
        {text}
      </p>
    </div>
  )
}

/** An answer: the assistant's avatar on the left, the answer in a white card, then its feedback and meta line. */
function AssistantTurn({ children, footer }: { children: ReactNode; footer?: ReactNode }) {
  return (
    <div className="flex gap-3">
      <AssistantAvatar />
      <div className="flex min-w-0 flex-1 flex-col gap-1.5">
        <div className="flex flex-col gap-3 rounded-lg rounded-tl-sm border border-band bg-canvas px-4 py-3">
          <span className="sr-only">{t('assistant.assistantSaid')}</span>
          {children}
        </div>
        {footer && <div className="flex flex-wrap items-center gap-x-3 pl-1">{footer}</div>}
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

/** AI-1: the quick questions offered before the first one, one row per question in a white card. */
function QuickQuestions({ items, onAsk }: { items: Question[]; onAsk: (text: string, task?: string) => void }) {
  if (items.length === 0) return null
  return (
    <div className="rounded-lg border border-band bg-canvas p-1.5">
      <p className="px-2.5 pt-1.5 pb-1 text-caption font-medium text-ink">{t('assistant.quickTitle')}</p>
      <ul className="flex flex-col">
        {items.map((item) => {
          const Icon = (item.task && TASK_ICONS[item.task]) || MessageSquare
          return (
            <li key={item.text}>
              <button type="button" onClick={() => onAsk(item.text, item.task)} className={cn('group flex min-h-11 w-full cursor-pointer items-center gap-3 rounded-md px-2.5 py-2 text-left hover:bg-chrome', MOTION)}>
                <span aria-hidden className="flex size-9 flex-none items-center justify-center rounded-md bg-band-blue text-primary-deep">
                  <Icon size={17} />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-caption text-ink">{item.label}</span>
                  {item.task && <span className="block text-[12px] leading-4 text-ink-meta">{tDynamic(`assistant.task.${item.task}`, '')}</span>}
                </span>
                <ChevronRight aria-hidden size={16} className={cn('flex-none text-ink-meta group-hover:text-ink', MOTION)} />
              </button>
            </li>
          )
        })}
      </ul>
    </div>
  )
}

/** Decided 30/11/2026: up to three next questions after the last answer, set under it. */
function NextQuestions({ items, onAsk }: { items: Question[]; onAsk: (text: string, task?: string) => void }) {
  if (items.length === 0) return null
  return (
    <div className="flex flex-col gap-2 pl-11">
      <p className="text-caption font-medium text-ink-meta">{t('assistant.suggestionsTitle')}</p>
      {items.map((item) => (
        <button key={item.text} type="button" onClick={() => onAsk(item.text, item.task)} className={cn('group flex min-h-11 cursor-pointer items-start gap-2 self-start rounded-md border border-band bg-canvas px-3 py-2 text-left text-caption text-ink-body hover:border-primary/60 hover:bg-band-blue md:min-h-9 md:py-1.5', MOTION)}>
          <CornerDownRight aria-hidden size={14} className={cn('mt-[3px] flex-none text-ink-meta group-hover:text-primary', MOTION)} />
          <span className="min-w-0">{item.label}</span>
        </button>
      ))}
    </div>
  )
}

/**
 * Before the first question: the brand band of the header runs on with the greeting, and the quick
 * questions sit in a card that overlaps its lower edge.
 */
function Welcome({ quick, onAsk }: { quick: Question[]; onAsk: (text: string, task?: string) => void }) {
  return (
    <div className="-mx-4 -mt-5 flex flex-col">
      <div className="relative overflow-hidden bg-hero px-5 pt-4 pb-14 text-on-hero">
        <HeroRings />
        <h2 className="relative text-page-title text-on-hero">{t('assistant.greeting')}</h2>
        <p className="relative mt-2 text-caption text-on-hero/85">{t('assistant.empty')}</p>
      </div>
      <div className="relative -mt-9 px-4">
        <QuickQuestions items={quick} onAsk={onAsk} />
      </div>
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
  // The count only shows near the limit, where it helps
  const nearLimit = draft.length > MAX_QUESTION - 400
  return (
    <form
      className="flex-none border-t border-band bg-canvas px-3 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:px-4"
      onSubmit={(event) => {
        event.preventDefault()
        onSubmit()
      }}
    >
      {/* A filled box at rest that turns white with the accent edge while typing; a click anywhere in it reaches the field */}
      <div
        onClick={(event) => {
          if (!(event.target instanceof Element) || !event.target.closest('button')) box.current?.focus()
        }}
        className={cn(
          'cursor-text rounded-lg border border-transparent bg-chrome outline-2 outline-solid outline-transparent transition-[border-color,background-color,outline-color] duration-200 ease-out hover:border-ink/15 has-[textarea:focus]:border-primary has-[textarea:focus]:bg-canvas has-[textarea:focus]:outline-primary/10 motion-reduce:transition-none',
          disabled && 'cursor-not-allowed opacity-60 hover:border-transparent',
        )}
      >
        <Textarea
          ref={box}
          value={draft}
          onChange={(event) => onDraft(event.target.value)}
          onKeyDown={onKeyDown}
          rows={1}
          maxLength={MAX_QUESTION}
          placeholder={t('assistant.placeholder')}
          aria-label={t('assistant.question')}
          aria-description={t('assistant.keyHint')}
          enterKeyHint="send"
          disabled={disabled}
          className="block max-h-40 min-h-11 resize-none overflow-y-auto rounded-lg border-0 bg-transparent px-3.5 pt-3 pb-1 outline-0 placeholder:text-ink-meta hover:not-focus-visible:border-0 focus-visible:outline-0 disabled:bg-transparent md:min-h-10"
        />
        <div className="flex items-center gap-2 pt-1 pr-2 pb-2 pl-3.5">
          {/* AI-8: what the assistant is looking at, attached to the question */}
          <span title={viewing} className="flex min-w-0 items-center gap-1.5 text-[12px] leading-4 text-ink-meta">
            <Eye aria-hidden size={14} className="flex-none" />
            <span className="sr-only">{viewing}</span>
            <span aria-hidden className="truncate first-letter:uppercase">{t(`assistant.context.${context}`)}</span>
          </span>
          <span className="flex-1" />
          {nearLimit && <span className="flex-none text-[12px] leading-4 text-ink-meta tabular-nums">{draft.length}/{MAX_QUESTION}</span>}
          {streaming ? (
            <Button variant="secondary" aria-label={t('assistant.stop')} title={t('assistant.stop')} onClick={onStop}>
              <Square aria-hidden size={14} className="fill-current" />
            </Button>
          ) : (
            <Button type="submit" aria-label={t('assistant.send')} title={t('assistant.sendHint')} disabled={disabled || !draft.trim()}>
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
      {/* The brand band, as on the home page's welcome panel; on it only on-hero text and pale fills */}
      <header className="relative flex flex-none items-center gap-3 overflow-hidden bg-hero py-3 pr-2 pl-4 text-on-hero">
        {/* On the welcome screen the band runs on below with its own rings */}
        {!(empty && !showHistory) && <HeroRings />}
        <AssistantAvatar size="md" onHero />
        <div className="relative min-w-0 flex-1">
          <SheetTitle className="truncate text-link font-semibold text-on-hero">{t('assistant.title')}</SheetTitle>
          <p className="truncate text-caption text-on-hero/80">{subtitle}</p>
        </div>
        <div className="relative flex flex-none items-center">
          <IconButton label={t('assistant.history')} tone="neutral" aria-pressed={showHistory} onClick={() => setShowHistory((value) => !value)} className={cn('text-on-hero/85 hover:bg-on-hero/15 hover:text-on-hero', showHistory && 'bg-on-hero/15 text-on-hero')}>
            <History aria-hidden size={18} />
          </IconButton>
          <IconButton
            label={t('assistant.newConversation')}
            tone="neutral"
            disabled={turn?.streaming}
            className="text-on-hero/85 hover:bg-on-hero/15 hover:text-on-hero"
            onClick={() => {
              setTurn(null)
              setSuggestions([])
              setShowHistory(false)
              onOpen(null)
            }}
          >
            <MessageSquarePlus aria-hidden size={18} />
          </IconButton>
          <IconButton label={t('common.close')} tone="neutral" onClick={onClose} className="text-on-hero/85 hover:bg-on-hero/15 hover:text-on-hero">
            <X aria-hidden size={18} />
          </IconButton>
        </div>
      </header>
      <SheetDescription className="sr-only">{t('assistant.description')}</SheetDescription>

      <div className="min-h-0 flex-1 overflow-x-hidden overflow-y-auto overscroll-contain bg-chrome px-4 py-5">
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
                <AssistantTurn
                  key={message.id}
                  footer={
                    <>
                      {conversationId && <Feedback conversationId={conversationId} message={message} />}
                      <AnswerMeta task={message.task} model={message.model} />
                    </>
                  }
                >
                  <Answer text={message.content} names={names} />
                </AssistantTurn>
              ),
            )}
            {turn && (
              <>
                <UserBubble text={turn.question} />
                <AssistantTurn footer={!turn.streaming && turn.answer ? <AnswerMeta task={turn.task} model={turn.model} /> : undefined}>
                  {turn.answer && <Answer text={turn.answer} names={names} />}
                  {turn.streaming && (turn.status || !turn.answer) && <WorkingLine text={turn.status ?? t('assistant.thinking')} />}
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
    <label className="flex cursor-pointer items-center gap-3 rounded-lg border border-band bg-canvas px-3.5 py-3">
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
    <div className="flex flex-col items-center gap-3 rounded-lg border border-band bg-canvas px-6 py-8 text-center">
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
      <ul className="flex flex-col gap-0.5 rounded-lg border border-band bg-canvas p-1.5">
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
          // With a mouse the question box takes the focus, so typing starts at once. On a touch screen the
          // drawer itself does (the field would pop the keyboard); never a header button, whose tooltip would show
          onOpenAutoFocus={(event) => {
            event.preventDefault()
            const drawer = event.currentTarget
            if (!(drawer instanceof HTMLElement)) return
            const field = window.matchMedia('(pointer: fine)').matches ? drawer.querySelector<HTMLTextAreaElement>('textarea:not(:disabled)') : null
            ;(field ?? drawer).focus()
          }}
        >
          {open && <AssistantPanel conversationId={conversationId} context={screen.context} contextRef={screen.ref} roles={me.roles} onOpen={(id) => url.set({ ai: id ?? 'new' })} onClose={() => url.set({ ai: null })} />}
        </SheetContent>
      </Sheet>
    </>
  )
}
