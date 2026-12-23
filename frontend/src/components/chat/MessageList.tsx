import { FileText } from 'lucide-react'
import { useState } from 'react'
import type { ReactNode } from 'react'
import { t } from '../../i18n'
import { chatFileUrl } from '../../lib/api'
import { filesOf, fileSize, imagesOf, messageTime, systemText } from '../../lib/chat'
import { customersOf } from '../../lib/customerTags'
import { splitMentions } from '../../lib/mentions'
import type { ChatFile, ChatMember, ChatMessage } from '../../lib/types'
import { cn } from '../../lib/utils'
import { stickerLabel, stickerOf, stickerUrl } from '../../lib/stickers'
import { ChatFace } from './ChatFace'
import { ChatImagePreview } from './ChatImagePreview'
import { CustomerCard } from './CustomerCard'

/** The text of a message, with the people it mentions and the customers it tags picked out. */
function Body({ message, members }: { message: ChatMessage; members: ChatMember[] }) {
  const names = [...message.mentions.map((id) => members.find((member) => member.id === id)?.name ?? ''), ...customersOf(message).map((customer) => customer.name)].filter(Boolean)
  return (
    <>
      {splitMentions(message.body ?? '', names).map((part, index) =>
        part.mention ? (
          <span key={index} className="font-medium text-primary-deep">
            {part.text}
          </span>
        ) : (
          <span key={index}>{part.text}</span>
        ),
      )}
    </>
  )
}

/**
 * Decided 22/12/2026 (owner): an image stands on its own, outside the bubble, whole and as it is: no
 * frame, no rounded corners, nothing cropped. Several sit side by side where they fit.
 */
function Images({ files, own, onImage }: { files: ChatFile[]; own: boolean; onImage: (id: string) => void }) {
  return (
    <div className={cn('flex flex-wrap items-end gap-1', own && 'justify-end')}>
      {files.map((file) => (
        <button key={file.id} type="button" onClick={() => onImage(file.id)} aria-label={t('chat.openImage', { name: file.name })} className="block max-w-full cursor-pointer">
          <img src={chatFileUrl(file.id)} alt={file.name} loading="lazy" className={cn('block h-auto w-auto max-w-full', files.length > 1 ? 'max-h-48' : 'max-h-80')} />
        </button>
      ))}
    </div>
  )
}

/** C4: files other than images are a row to download, inside the bubble. */
function Documents({ files }: { files: ChatFile[] }) {
  if (files.length === 0) return null
  return (
    <div className="mb-1 flex flex-col gap-1">
      {files.map((file) => (
        <a
          key={file.id}
          href={chatFileUrl(file.id, true)}
          aria-label={t('chat.download', { name: file.name })}
          className="flex min-h-11 items-center gap-2 rounded-md bg-canvas/60 px-2 py-1.5 text-caption text-primary hover:underline"
        >
          <FileText aria-hidden size={18} className="flex-none" />
          <span className="min-w-0 flex-1 truncate">{file.name}</span>
          <span className="flex-none text-ink-meta">{fileSize(file.size)}</span>
        </a>
      ))}
    </div>
  )
}

/** Brief outline on a message reached from search or a notification. */
const FOCUS_CLASS = 'ring-2 ring-primary ring-offset-2 ring-offset-canvas'

/**
 * C2, C3: messages oldest first. Own messages sit right on a blue band, others left on grey, each run
 * of one person's messages joined like Facebook's bubbles; in a
 * group the sender's name heads each run of their messages. Used by the chat and, read-only, by the
 * GA head's review.
 */
export function MessageList({
  messages,
  members,
  meId,
  group,
  menu,
  footer,
  focusSeq,
}: {
  messages: ChatMessage[]
  members: ChatMember[]
  /** Null for the GA head's review, where nobody's messages are "own". */
  meId: string | null
  group: boolean
  /** The "…" menu of a message, if it has one. */
  menu?: (message: ChatMessage) => ReactNode
  /** Under a message: "seen", or a failed send. */
  footer?: (message: ChatMessage) => ReactNode
  /** A message to point out (search result, @mention); it gets `id="msg-<seq>"` like all others. */
  focusSeq?: number | null
}) {
  const byId = new Map(members.map((member) => [member.id, member]))
  const [viewing, setViewing] = useState<string | null>(null)
  return (
    <>
    <ol className="@container flex flex-col gap-1">
      {messages.map((message, index) => {
        if (message.kind === 'SYSTEM')
          return (
            <li key={message.seq} id={`msg-${message.seq}`} className="py-2 text-center text-caption text-ink-meta">
              {systemText(message)}
            </li>
          )
        const own = message.senderId === meId
        const previous = messages[index - 1]
        const startsRun = !previous || previous.kind === 'SYSTEM' || previous.senderId !== message.senderId
        const next = messages[index + 1]
        const endsRun = !next || next.kind === 'SYSTEM' || next.senderId !== message.senderId
        const sticker = message.deletedAt ? null : stickerOf(message)
        const files = message.deletedAt ? [] : filesOf(message)
        const images = files.filter((file) => file.kind === 'IMAGE')
        const documents = files.filter((file) => file.kind !== 'IMAGE')
        const imagesOnly = images.length > 0 && documents.length === 0 && !message.body
        return (
          <li key={message.seq} id={`msg-${message.seq}`} className={cn('group flex flex-col', own ? 'items-end' : 'items-start', (startsRun || images.length > 0 || customersOf(previous).length > 0 || filesOf(previous).length > 0) && index > 0 && 'mt-2')}>
            {group && !own && startsRun && <p className="mb-0.5 pl-10 text-caption text-ink-meta">{message.senderName}</p>}
            {/* Decided 18/12/2026 (owner), as Facebook does: the sender's round photo beside the last
                message of their run; the others keep its place, so the run stays aligned */}
            <div className="flex w-full items-end gap-2">
              {!own && (
                <span className="size-8 flex-none">
                  {endsRun && message.senderId && (
                    <ChatFace person={byId.get(message.senderId) ?? { id: message.senderId, name: message.senderName ?? '' }} className="size-8 text-xs" />
                  )}
                </span>
              )}
              <div className={cn('flex min-w-0 flex-1 flex-col gap-1', own ? 'items-end' : 'items-start')}>
              {images.length > 0 && !imagesOnly && (
                <div className="max-w-[85%] @lg:max-w-[70%]">
                  <Images files={images} own={own} onImage={setViewing} />
                </div>
              )}
              {/* By the width of the conversation, not of the screen: the floating window is narrow on a wide one */}
              <div className={cn('flex max-w-[85%] min-w-0 items-center gap-1 @lg:max-w-[70%]', own && 'flex-row-reverse')}>
                {/* Decided 18/12/2026 (owner): a sticker stands on its own, with no bubble behind it */}
                {sticker ? (
                  <div className={cn('flex flex-col', own ? 'items-end' : 'items-start', focusSeq === message.seq && FOCUS_CLASS)}>
                    <img src={stickerUrl(sticker)} alt={t('sticker.alt', { name: stickerLabel(sticker) })} width={96} height={96} loading="lazy" decoding="async" className="size-24" />
                    <span className="text-xs text-ink-meta">{messageTime(message.createdAt)}</span>
                  </div>
                ) : imagesOnly ? (
                  <div className={cn('min-w-0', focusSeq === message.seq && FOCUS_CLASS)}>
                    <Images files={images} own={own} onImage={setViewing} />
                    <span className={cn('mt-0.5 block text-xs text-ink-meta', own && 'text-right')}>{messageTime(message.createdAt)}</span>
                  </div>
                ) : (
                <div
                  className={cn(
                    'min-w-0 rounded-xl px-3 py-2 text-link break-words whitespace-pre-wrap transition-shadow duration-200 motion-reduce:transition-none',
                    own ? 'bg-band-blue text-ink-body' : 'bg-chrome text-ink-body',
                    // Decided 18/12/2026 (owner), as Facebook does: a run of one person's messages reads as
                    // one block, its corners tight where two messages meet, on the sender's side
                    own ? [!startsRun && 'rounded-tr-sm', !endsRun && 'rounded-br-sm'] : [!startsRun && 'rounded-tl-sm', !endsRun && 'rounded-bl-sm'],
                    message.deletedAt && 'text-ink-meta italic',
                    focusSeq === message.seq && FOCUS_CLASS,
                  )}
                >
                  <Documents files={documents} />
                  {message.deletedAt ? t('chat.recalled') : message.body ? <Body message={message} members={members} /> : null}
                  <span className="mt-0.5 block text-right text-xs text-ink-meta">
                    {message.editedAt && !message.deletedAt && `${t('chat.edited')} · `}
                    {messageTime(message.createdAt)}
                  </span>
                </div>
                )}
                {menu && !message.deletedAt && <div className="flex-none opacity-100 md:opacity-0 md:group-focus-within:opacity-100 md:group-hover:opacity-100">{menu(message)}</div>}
              </div>
              {/* Decided 22/12/2026 (owner): the cards stand on their own under the text, outside its bubble */}
              {customersOf(message).map((customer) => (
                <CustomerCard key={`${customer.kind}:${customer.id}`} customer={customer} />
              ))}
              </div>
            </div>
            {footer?.(message)}
          </li>
        )
      })}
    </ol>
    <ChatImagePreview images={imagesOf(messages)} imageId={viewing} onShow={setViewing} onClose={() => setViewing(null)} />
    </>
  )
}
