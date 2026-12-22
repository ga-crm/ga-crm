import { useMutation, useQuery } from '@tanstack/react-query'
import { Check, SendHorizontal } from 'lucide-react'
import { useId, useLayoutEffect, useRef, useState } from 'react'
import { useMe } from '../auth/useMe'
import { initials } from '../lib/initials'
import { formatDateTime, t } from '../i18n'
import { api, errorMessage } from '../lib/api'
import { activeMention, insertMention, keptMentions, splitMentions } from '../lib/mentions'
import { queries } from '../lib/queries'
import { toast } from '../lib/toast'
import type { MentionCandidate, ThreadComment } from '../lib/types'
import { cn } from '@/lib/utils'
import { Button, FormError, Textarea } from './ui'

/** The comment text, with the people it mentions picked out. */
function CommentBody({ comment, userNames }: { comment: ThreadComment; userNames: Record<string, string> }) {
  const names = comment.mentions.map((id) => userNames[id]).filter(Boolean)
  return (
    <p className="whitespace-pre-wrap text-ink-body">
      {splitMentions(comment.body, names).map((part, index) =>
        part.mention ? (
          <strong key={index} className="font-medium text-ink">
            {part.text}
          </strong>
        ) : (
          part.text
        ),
      )}
    </p>
  )
}

/**
 * Decided 29/11/2026: a long comment shows three lines and a "Xem thêm" to open the rest. The link
 * appears only when the text is cut.
 */
function ClampedComment({ comment, userNames }: { comment: ThreadComment; userNames: Record<string, string> }) {
  const box = useRef<HTMLDivElement>(null)
  const [open, setOpen] = useState(false)
  const [cut, setCut] = useState(false)
  useLayoutEffect(() => {
    const element = box.current
    if (element && !open) setCut(element.scrollHeight > element.clientHeight + 1)
  }, [comment.body, open])
  return (
    <div className="mt-1">
      <div ref={box} className={cn('break-words', !open && 'line-clamp-3')}>
        <CommentBody comment={comment} userNames={userNames} />
      </div>
      {(cut || open) && (
        <button type="button" className="mt-0.5 cursor-pointer text-caption text-primary hover:underline" aria-expanded={open} onClick={() => setOpen((value) => !value)}>
          {t(open ? 'comments.showLess' : 'comments.showMore')}
        </button>
      )}
    </div>
  )
}

/**
 * The one-line box that writes a comment naming nobody, growing with the text. `draft` / `onDraft`
 * let the caller keep what is typed while the person looks at another record.
 */
export function CommentBox({ path, sentDetail, onSaved, compact = false, draft = '', onDraft }: { path: string; sentDetail: string; onSaved: () => Promise<unknown>; /** A narrow panel: no avatar, the send button is its icon, and it confirms in place, as a toast would cover the box. */ compact?: boolean; draft?: string; onDraft?: (body: string) => void }) {
  const [body, setBody] = useState(draft)
  const box = useRef<HTMLTextAreaElement>(null)
  const { data: me } = useMe()
  const [sent, setSent] = useState(false)
  const write = (text: string) => {
    setBody(text)
    setSent(false)
    onDraft?.(text)
  }
  const add = useMutation({
    mutationFn: () => api.post(`${path}/comments`, { body: body.trim(), mentions: [] }),
    onSuccess: async () => {
      await onSaved()
      if (!compact) toast.success(t('toast.commentSent'), sentDetail)
      write('')
      setSent(true)
      // The box grew with the text: back to one line
      if (box.current) box.current.style.height = ''
    },
  })
  const send = () => {
    if (body.trim() && !add.isPending) add.mutate()
  }
  return (
    <div>
      <div className="flex items-end gap-2">
        {me && !compact && (
          <span aria-hidden className="mb-1.5 hidden size-8 flex-none items-center justify-center rounded-full bg-primary text-[11px] font-medium text-on-primary sm:flex">
            {initials(me.user.name)}
          </span>
        )}
        <textarea
          ref={box}
          data-own-focus
          aria-label={t('comments.box')}
          rows={1}
          maxLength={2000}
          placeholder={t(compact && sent ? 'comments.sentPlaceholder' : 'comments.placeholderPlain')}
          value={body}
          onChange={(event) => {
            write(event.target.value)
            // One line that grows with what is typed, up to about six lines
            const element = event.target
            element.style.height = 'auto'
            element.style.height = `${Math.min(element.scrollHeight, 160)}px`
          }}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
              event.preventDefault()
              send()
            }
          }}
          className="block min-h-11 min-w-0 flex-1 resize-none rounded-lg border border-ink/15 bg-canvas px-3 py-2.5 text-link text-ink-body outline-none transition-colors duration-200 ease-out placeholder:text-ink/25 hover:not-focus:border-primary/70 focus:border-primary motion-reduce:transition-none md:min-h-10 md:py-2 md:text-caption"
        />
        <Button className="flex-none" aria-label={t('leads.addComment')} disabled={!body.trim() || add.isPending} onClick={send}>
          {compact && sent ? <Check aria-hidden size={16} className="text-success" /> : <SendHorizontal aria-hidden size={16} />}
          {!compact && <span className="hidden sm:inline">{t('comments.send')}</span>}
        </Button>
      </div>
      {compact && (
        <p role="status" className="sr-only">
          {sent ? `${t('toast.commentSent')} ${sentDetail}` : ''}
        </p>
      )}
      {add.isError && <FormError message={errorMessage(add.error)} />}
    </div>
  )
}

/** Comments newest first, under the box that writes one, like the lead's notes. */
export function CommentFeed({ comments, userNames, className }: { comments: ThreadComment[]; userNames: Record<string, string>; className?: string }) {
  const newest = [...comments].reverse()
  if (newest.length === 0) return <p className="px-4 py-6 text-center text-caption text-ink-meta sm:px-5">{t('comments.empty')}</p>
  return (
    <ol className={cn('divide-y divide-band', className)}>
      {newest.map((comment) => {
        const author = userNames[comment.authorUserId] ?? '-'
        return (
          <li key={comment.id} className="flex gap-3 px-4 py-3 sm:px-5">
            <span aria-hidden className="mt-0.5 flex size-7 flex-none items-center justify-center rounded-full bg-chrome text-[11px] font-medium text-ink-meta">
              {initials(author)}
            </span>
            <div className="min-w-0 flex-1 text-caption">
              <p className="flex flex-wrap items-center gap-x-2">
                <span className="font-medium text-ink">{author}</span>
                <span className="text-ink-meta tabular-nums">{formatDateTime(comment.createdAt)}</span>
              </p>
              <ClampedComment comment={comment} userNames={userNames} />
            </div>
          </li>
        )
      })}
    </ol>
  )
}

/**
 * CMT-1 + CMT-5: a thread of comments, oldest first, and a box to add one. Typing "@" offers the
 * people who see the lead or client (`path` is `/leads/{id}` or `/clients/{id}`).
 */
export function CommentThread({
  comments,
  userNames,
  path,
  sentDetail,
  onSaved,
  mentions = true,
  feed = false,
}: {
  comments: ThreadComment[]
  userNames: Record<string, string>
  path: string
  sentDetail: string
  onSaved: () => Promise<unknown>
  /** Decided 29/11/2026: a lead's comments name nobody; they stay between whoever looks after it. */
  mentions?: boolean
  /** Decided 29/11/2026: a framed feed, the box on top and the comments below, newest first. */
  feed?: boolean
}) {
  const [body, setBody] = useState('')
  const [picked, setPicked] = useState<MentionCandidate[]>([])
  const [mention, setMention] = useState<{ start: number; query: string } | null>(null)
  const [active, setActive] = useState(0)
  const box = useRef<HTMLTextAreaElement>(null)
  const listId = useId()
  const candidates = useQuery({ ...queries.mentionable(path, mention?.query ?? ''), enabled: mentions && mention !== null })
  const options = mention ? (candidates.data?.items ?? []) : []
  const open = mention !== null && options.length > 0

  const add = useMutation({
    mutationFn: () => api.post(`${path}/comments`, { body: body.trim(), mentions: mentions ? keptMentions(body, picked) : [] }),
    onSuccess: async () => {
      await onSaved()
      toast.success(t('toast.commentSent'), sentDetail)
      setBody('')
      // The box grew with the text: back to one line
      if (box.current) box.current.style.height = ''
      setPicked([])
      setMention(null)
    },
  })

  const track = (text: string, caret: number) => {
    if (!mentions) return
    setMention(activeMention(text, caret))
    setActive(0)
  }
  const choose = (person: MentionCandidate) => {
    if (!mention || !box.current) return
    const next = insertMention(body, mention.start, box.current.selectionStart, person.name)
    setBody(next.text)
    setPicked((list) => [...list.filter((item) => item.id !== person.id), person])
    setMention(null)
    requestAnimationFrame(() => {
      box.current?.focus()
      box.current?.setSelectionRange(next.caret, next.caret)
    })
  }

  if (feed)
    return (
      <>
        <div className="border-b border-band bg-chrome p-3">
          <CommentBox path={path} sentDetail={sentDetail} onSaved={onSaved} />
        </div>
        <CommentFeed comments={comments} userNames={userNames} className="max-h-[32rem] overflow-y-auto" />
      </>
    )
  return (
    <>
      {comments.length === 0 ? (
        <p className="mt-2 text-caption text-ink-meta">{t('comments.empty')}</p>
      ) : (
        <ul className="mt-2 space-y-2">
          {comments.map((comment) => (
            <li key={comment.id} className="rounded-md bg-chrome px-3 py-2 text-caption">
              <CommentBody comment={comment} userNames={userNames} />
              <p className="mt-1 text-ink-meta">
                {userNames[comment.authorUserId] ?? '-'} · {formatDateTime(comment.createdAt)}
              </p>
            </li>
          ))}
        </ul>
      )}
      <div className="relative mt-3">
        <Textarea
          ref={box}
          aria-label={t('comments.box')}
          {...(mentions && {
            role: 'combobox',
            'aria-autocomplete': 'list' as const,
            'aria-expanded': open,
            'aria-controls': listId,
            'aria-activedescendant': open ? `${listId}-${active}` : undefined,
          })}
          rows={2}
          maxLength={2000}
          placeholder={t(mentions ? 'comments.placeholder' : 'comments.placeholderPlain')}
          value={body}
          onChange={(event) => {
            setBody(event.target.value)
            track(event.target.value, event.target.selectionStart)
          }}
          onClick={(event) => track(body, event.currentTarget.selectionStart)}
          onBlur={() => setMention(null)}
          onKeyDown={(event) => {
            if (!open) return
            if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
              event.preventDefault()
              const step = event.key === 'ArrowDown' ? 1 : -1
              setActive((index) => (index + step + options.length) % options.length)
            } else if (event.key === 'Enter' || event.key === 'Tab') {
              event.preventDefault()
              choose(options[active])
            } else if (event.key === 'Escape') {
              event.preventDefault()
              setMention(null)
            }
          }}
         
        />
        {open && (
          <ul id={listId} role="listbox" aria-label={t('comments.mentionList')} className="absolute top-full left-0 z-10 mt-1 max-h-56 w-full max-w-sm overflow-y-auto rounded-md border border-hairline bg-canvas py-1">
            {options.map((person, index) => (
              <li
                key={person.id}
                id={`${listId}-${index}`}
                role="option"
                aria-selected={index === active}
                // Keep the focus in the text box
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => choose(person)}
                className={`flex min-h-10 cursor-pointer items-center justify-between gap-2 px-3 text-caption ${index === active ? 'bg-chrome' : ''}`}
              >
                <span className="truncate text-ink">{person.name}</span>
                {person.agentCode && <span className="flex-none text-ink-meta tabular-nums">{person.agentCode}</span>}
              </li>
            ))}
          </ul>
        )}
      </div>
      {mentions && <p className="mt-1 text-caption text-ink-meta">{t('comments.mentionHint')}</p>}
      <FormError message={add.isError ? errorMessage(add.error) : undefined} />
      <Button variant="secondary" className="mt-1" disabled={!body.trim() || add.isPending} onClick={() => add.mutate()}>
        {t('leads.addComment')}
      </Button>
    </>
  )
}
