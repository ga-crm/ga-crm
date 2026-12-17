import { useQuery } from '@tanstack/react-query'
import { Maximize2, MessageCircle, MessageSquarePlus, X } from 'lucide-react'
import { useEffect, useState, useSyncExternalStore } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { cn } from '@/lib/utils'
import { t } from '../../i18n'
import { errorMessage } from '../../lib/api'
import { chatPreview, messageTime } from '../../lib/chat'
import { closeWindow, dismissBubble, keepKnown, MAX_BUBBLES, maxWindows, minimise, openWindow, useChatDock, withUnread } from '../../lib/chatDock'
import { FAB_CLASS, fabBottom } from '../../lib/floatingButtons'
import { usePresence } from '../../lib/presence'
import { queries } from '../../lib/queries'
import type { ChatConversation, ChatConversationItem } from '../../lib/types'
import { useUrlState } from '../../lib/useUrlState'
import { Alert, IconButton, PresenceDot, Spinner } from '../ui'
import { ChatFace } from './ChatFace'
import { ClearChatDialog, NewChatDialog } from './ChatDialogs'
import { ChatThread } from './ChatThread'

/** The window's width, kept current as it is resized. */
const subscribeWidth = (listener: () => void) => {
  window.addEventListener('resize', listener)
  return () => {
    window.removeEventListener('resize', listener)
  }
}
const useWidth = () => useSyncExternalStore(subscribeWidth, () => window.innerWidth)
/** Below this width a conversation takes the whole screen, as Facebook does on phones. */
const PHONE = 640

/**
 * Decided 18/12/2026 (owner): chat inside the GA (C2, C3) as Facebook does it. The round chat button
 * above "add a lead" opens the list of conversations (`?chat=list`). A conversation opens in a window
 * docked at the bottom, left of the round buttons: two side by side from 1280 px, one below. "—"
 * turns it into a round bubble above the chat button, "×" closes it. A new message adds a bubble with
 * its count and never opens a window by itself. What is open is kept on this device (`lib/chatDock`).
 * On phones a conversation takes the whole screen. Hidden on the chat screen, the full version.
 */
export function FloatingChat({ meId, slot, aboveAssistant }: { meId: string; slot: number; aboveAssistant: boolean }) {
  const url = useUrlState()
  const navigate = useNavigate()
  const { pathname } = useLocation()
  const width = useWidth()
  const phone = width < PHONE
  const [dock, change] = useChatDock(meId)
  const [clearing, setClearing] = useState<ChatConversation | null>(null)
  const listOpen = url.get('chat') === 'list'
  const unread = useQuery(queries.chatUnread())
  const conversations = useQuery(queries.chatConversations())
  const count = unread.data?.unread ?? 0
  const onChatScreen = pathname.startsWith('/chat')
  const max = phone ? 1 : maxWindows(width)
  const closeList = () => url.set({ chat: null })

  // A new message adds a bubble; a conversation the person left goes from the dock
  const items = conversations.data?.items
  useEffect(() => {
    if (!items) return
    change((state) => withUnread(keepKnown(state, new Set(items.map((item) => item.id))), items.filter((item) => item.unread > 0 && !item.muted)))
  }, [items, change])

  // Escape closes the list, as it would a dialog; a dialog or menu opened from it closes first
  useEffect(() => {
    if (!listOpen) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented || document.querySelector('[role="dialog"][data-state="open"], [role="menu"]')) return
      url.set({ chat: null })
    }
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('keydown', onKey)
    }
  }, [listOpen, url])

  if (onChatScreen) return null
  const byId = new Map((items ?? []).map((item) => [item.id, item]))
  const open = (id: string) => {
    change((state) => openWindow(state, id, max))
    closeList()
  }
  const full = (query = '') => {
    closeList()
    navigate(`/chat${query}`)
  }
  const windows = dock.windows.slice(0, max)
  const busy = listOpen || (phone && windows.length > 0) || url.get('ai') !== '' || url.get('notes') === '1' || url.get('addLead') === '1'
  // Short screens keep fewer bubbles, so the column never reaches the header
  const room = Math.max(0, Math.floor((window.innerHeight - 96 - fabBottom(slot + 1, aboveAssistant)) / 60))
  const shown = dock.bubbles.slice(0, Math.min(MAX_BUBBLES, room))
  const hidden = dock.bubbles.length - shown.length

  return (
    <>
      <button
        type="button"
        onClick={() => url.set({ chat: 'list' }, { push: true })}
        aria-label={count > 0 ? t('chat.iconUnread', { count }) : t('chat.icon')}
        title={t('chat.icon')}
        style={{ bottom: fabBottom(slot, aboveAssistant) }}
        className={cn(FAB_CLASS, busy && 'pointer-events-none opacity-0')}
      >
        <MessageCircle aria-hidden size={22} />
        {count > 0 && <Count value={count} />}
      </button>

      {/* The bubbles: conversations minimised or with new messages, newest nearest the chat button */}
      {[...shown, ...(hidden > 0 ? ['more'] : [])].map((id, index) => (
        <div key={id} style={{ bottom: fabBottom(slot + 1 + index, aboveAssistant) }} className={cn('group fixed right-5 z-40 md:right-7', busy && 'pointer-events-none opacity-0')}>
          {id === 'more' ? (
            <button
              type="button"
              onClick={() => url.set({ chat: 'list' }, { push: true })}
              aria-label={t('chat.moreBubbles', { count: hidden })}
              title={t('chat.moreBubbles', { count: hidden })}
              className="flex size-12 cursor-pointer items-center justify-center rounded-full border-2 border-canvas bg-chrome text-caption font-medium text-ink-body hover:bg-band"
            >
              +{hidden}
            </button>
          ) : (
            <Bubble
              item={byId.get(id)}
              onOpen={() => open(id)}
              onDismiss={() => change((state) => dismissBubble(state, id, byId.get(id)?.updatedAt ?? new Date().toISOString()))}
            />
          )}
        </div>
      ))}

      {/* The docked windows, newest nearest the round buttons; on phones one window, full screen */}
      {windows.length > 0 && (
        <div className={cn('fixed z-40 flex items-end gap-3', phone ? 'inset-0' : 'right-20 bottom-0 flex-row-reverse md:right-[5.5rem]')}>
          {windows.map((id) => (
            <section
              key={id}
              aria-label={byId.get(id)?.title ?? t('chat.title')}
              className={cn(
                'flex flex-col overflow-hidden border border-band bg-canvas text-ink-body',
                phone ? 'm-2 h-[calc(100dvh-1rem)] w-[calc(100vw-1rem)] rounded-lg' : 'h-[min(455px,calc(100dvh-5rem))] w-[330px] rounded-t-lg border-b-0',
              )}
            >
              <ChatThread
                compact
                conversationId={id}
                meId={meId}
                onBack={phone ? () => {
                  change((state) => minimise(state, id))
                  url.set({ chat: 'list' }, { push: true })
                } : undefined}
                onOpenMembers={() => full(`?c=${id}&dialog=members`)}
                menuItems={(detail) => [
                  { label: t('chat.openFull'), onSelect: () => full(`?c=${id}`) },
                  { label: t('chat.clear'), danger: true, onSelect: () => setClearing(detail) },
                ]}
                onMinimise={() => change((state) => minimise(state, id))}
                onClose={() => change((state) => closeWindow(state, id))}
              />
            </section>
          ))}
        </div>
      )}

      <ClearChatDialog conversation={clearing} onClose={() => setClearing(null)} onCleared={(id) => change((state) => closeWindow(state, id))} />

      {listOpen && (
        <section
          aria-label={t('chat.title')}
          className="fixed inset-2 z-50 flex flex-col overflow-hidden rounded-lg border border-band bg-canvas text-ink-body sm:inset-auto sm:right-4 sm:bottom-4 sm:h-[min(600px,calc(100dvh-2rem))] sm:w-[380px]"
        >
          <ConversationList meId={meId} onOpen={open} onFull={() => full()} onClose={closeList} />
        </section>
      )}
    </>
  )
}

/** The red count on a round button or bubble. */
function Count({ value }: { value: number }) {
  return (
    <span aria-hidden className="absolute -top-1 -right-1 min-w-5 rounded-sm bg-alert px-1 text-center text-xs leading-5 font-medium text-canvas tabular-nums">
      {value > 99 ? '99+' : value}
    </span>
  )
}

/** One minimised conversation: its initials or the group mark, who is online, its unread count. */
function Bubble({ item, onOpen, onDismiss }: { item?: ChatConversationItem; onOpen: () => void; onDismiss: () => void }) {
  const statusOf = usePresence()
  const name = item?.title ?? t('chat.someone')
  const unread = item?.unread ?? 0
  return (
    <>
      <button
        type="button"
        onClick={onOpen}
        aria-label={unread > 0 ? t('chat.bubbleUnread', { name, count: unread }) : t('chat.bubbleOpen', { name })}
        title={name}
        className="relative flex size-12 cursor-pointer items-center justify-center rounded-full border-2 border-canvas bg-canvas transition-transform duration-200 ease-out hover:scale-105 motion-reduce:transition-none"
      >
        <ChatFace group={item?.kind === 'GROUP'} person={item?.other ?? { id: '', name }} className="size-full text-caption" />
        {item?.other && <PresenceDot status={statusOf(item.other.id)} className="absolute right-0 bottom-0 ring-2 ring-canvas" />}
        {unread > 0 && !item?.muted && <Count value={unread} />}
      </button>
      {/* Facebook shows the × on hover; here it also shows on focus, and always on touch screens */}
      <button
        type="button"
        onClick={onDismiss}
        aria-label={t('chat.bubbleDismiss', { name })}
        className="absolute -top-1 -left-1 flex size-5 cursor-pointer items-center justify-center rounded-full border border-band bg-canvas text-ink-meta opacity-100 hover:text-ink md:opacity-0 md:group-focus-within:opacity-100 md:group-hover:opacity-100"
      >
        <X aria-hidden size={12} />
      </button>
    </>
  )
}

function ConversationList({ meId, onOpen, onFull, onClose }: { meId: string; onOpen: (id: string) => void; onFull: () => void; onClose: () => void }) {
  const conversations = useQuery(queries.chatConversations())
  const [starting, setStarting] = useState(false)
  const statusOf = usePresence()
  const items = conversations.data?.items ?? []
  return (
    <>
      <header className="flex min-h-15 flex-none items-center gap-1 border-b border-band bg-chrome pr-2 pl-4">
        <h2 className="min-w-0 flex-1 truncate text-subhead font-medium text-ink">{t('chat.title')}</h2>
        <IconButton label={t('chat.newChat')} onClick={() => setStarting(true)}>
          <MessageSquarePlus aria-hidden size={18} />
        </IconButton>
        <IconButton tone="neutral" label={t('chat.openFull')} onClick={onFull}>
          <Maximize2 aria-hidden size={16} />
        </IconButton>
        <IconButton tone="neutral" label={t('common.close')} onClick={onClose}>
          <X aria-hidden size={18} />
        </IconButton>
      </header>
      <nav aria-label={t('chat.list')} className="min-h-0 flex-1 overflow-y-auto">
        {conversations.isPending && <Spinner />}
        {conversations.isError && <Alert>{errorMessage(conversations.error)}</Alert>}
        {conversations.data && items.length === 0 && <p className="px-4 py-8 text-center text-caption text-ink-meta">{t('chat.emptyListShort')}</p>}
        <ul>
          {items.map((item) => {
            const name = item.title ?? t('chat.someone')
            return (
              <li key={item.id}>
                <button type="button" onClick={() => onOpen(item.id)} className="flex w-full cursor-pointer items-center gap-3 px-4 py-2.5 text-left hover:bg-chrome">
                  <span className="relative flex-none">
                    <ChatFace group={item.kind === 'GROUP'} person={item.other} className="size-10 text-caption" />
                    {item.other && <PresenceDot status={statusOf(item.other.id)} className="absolute -right-0.5 -bottom-0.5 ring-2 ring-canvas" />}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-1.5">
                      <span className={cn('truncate text-caption', item.unread > 0 ? 'font-medium text-ink' : 'text-ink-list')}>{name}</span>
                      <span className="ml-auto flex-none text-xs text-ink-meta">{messageTime(item.updatedAt)}</span>
                    </span>
                    <span className="flex items-center gap-2">
                      <span className={cn('truncate text-caption', item.unread > 0 ? 'text-ink-body' : 'text-ink-meta')}>{chatPreview(item, meId)}</span>
                      {item.unread > 0 && (
                        <span className={cn('ml-auto min-w-5 flex-none rounded-sm px-1 text-center text-xs leading-5 font-medium tabular-nums', item.muted ? 'bg-band text-ink-meta' : 'bg-primary text-on-primary')}>
                          <span className="sr-only">{t('chat.unreadLabel')}</span>
                          {item.unread > 99 ? '99+' : item.unread}
                        </span>
                      )}
                    </span>
                  </span>
                </button>
              </li>
            )
          })}
        </ul>
      </nav>
      <NewChatDialog
        open={starting}
        onClose={() => setStarting(false)}
        onOpened={(id) => {
          setStarting(false)
          onOpen(id)
        }}
      />
    </>
  )
}
