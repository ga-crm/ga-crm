import { LayoutGrid, MessageCircle, NotebookPen, Sparkles, UserPlus, X } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import type { CSSProperties } from 'react'
import { useLocation } from 'react-router-dom'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/shadcn/dropdown-menu'
import { cn } from '@/lib/utils'
import { hasPermission } from '../auth/access'
import { t } from '../i18n'
import { aiValue, focusAssistant, useAiDock } from '../lib/aiDock'
import { dockLayout, fitWindows, useChatDock, windowsBesideAi } from '../lib/chatDock'
import { FAN_RADIUS, fanOffsets, TOOL_SIZE } from '../lib/floatingButtons'
import { canUseLeads } from '../lib/nav'
import type { Me } from '../lib/types'
import { useUrlState } from '../lib/useUrlState'
import { PHONE_WIDTH, useWindowWidth } from '../lib/useWindowWidth'
import { AiAssistant } from './AiAssistant'
import { FloatingChat } from './chat/FloatingChat'
import { CountBadge } from './CountBadge'
import { QuickAddLead } from './QuickAddLead'
import { QuickNotes } from './QuickNotes'

interface Tool {
  key: string
  label: string
  icon: LucideIcon
  /** What waits in this tool. The utility button shows the sum, so nothing is missed while it is closed. */
  count: number
  filled?: boolean
  open: () => void
}

/** The button is 56 px across; the menu's box runs from its bottom right corner to the farthest tool. */
const BUTTON = 56
const BOX = BUTTON / 2 + FAN_RADIUS + TOOL_SIZE / 2

/**
 * Decided 22/12/2026 (owner): one utility button on every screen in place of the four round buttons.
 * It opens the tools the person may use around itself: the chat, "add a lead", the notebook and the AI
 * assistant (AI-3). Its count is the sum of theirs. The chat list, "add a lead" and the notebook open from
 * the URL; conversations and the assistant are docked beside the button and stay until they are closed.
 */
export function FloatingTools({ me, chatUnread }: { me: Me; chatUnread: number }) {
  const url = useUrlState()
  const { pathname } = useLocation()
  const [open, setOpen] = useState(false)
  const button = useRef<HTMLButtonElement>(null)
  const picked = useRef<Tool | null>(null)
  const [dock, changeDock] = useChatDock(me.user.id)
  const width = useWindowWidth()
  const phone = width < PHONE_WIDTH
  const usesAi = me.permissions.includes('ai.use')
  const usesLeads = canUseLeads(me)
  // The chat screen is the full version of the chat window
  const usesChat = !pathname.startsWith('/chat')
  const [ai, setAi] = useAiDock(me.user.id)
  const aiOpen = usesAi && ai !== ''
  const layout = dockLayout(width, aiOpen, usesChat ? dock.windows.length : 0)
  // Opened again it keeps its conversation; conversations with no room left beside it become bubbles
  const openAi = (value: string) => {
    setAi(value)
    changeDock((state) => fitWindows(state, windowsBesideAi(window.innerWidth)))
    requestAnimationFrame(focusAssistant)
  }
  // A link with `?ai=` opens it, then the address is the screen's own again
  const linked = url.get('ai')
  useEffect(() => {
    if (!linked) return
    if (usesAi) openAi(aiValue(linked))
    url.set({ ai: null })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [linked])
  const show = (state: Record<string, string>) => () => url.set(state, { push: true })
  const tools: Tool[] = [
    ...(usesChat ? [{ key: 'chat', label: t('chat.icon'), icon: MessageCircle, count: chatUnread, open: show({ chat: 'list' }) }] : []),
    ...(usesLeads ? [{ key: 'lead', label: t('leads.quickAdd'), icon: UserPlus, count: 0, open: show({ addLead: '1' }) }] : []),
    { key: 'notes', label: t('notebook.open'), icon: NotebookPen, count: 0, open: show({ notes: '1' }) },
    ...(usesAi ? [{ key: 'ai', label: t('assistant.title'), icon: Sparkles, count: 0, filled: true, open: () => openAi(ai || 'new') }] : []),
  ]
  const count = tools.reduce((sum, tool) => sum + tool.count, 0)
  // Hidden while one of its tools is open in the same corner, or a conversation or the assistant fills a phone's screen
  const busy = (phone && aiOpen) || url.get('notes') === '1' || url.get('addLead') === '1' || (usesChat && (url.get('chat') === 'list' || (phone && dock.windows.length > 0)))

  return (
    <>
      {aiOpen && (
        <AiAssistant
          me={me}
          value={ai}
          phone={phone}
          covered={layout.aiCovered}
          onChange={setAi}
          onClose={() => {
            setAi('')
            requestAnimationFrame(() => button.current?.focus())
          }}
        />
      )}
      <QuickNotes />
      {usesLeads && <QuickAddLead manages={hasPermission(me, 'leads.manage')} />}
      <FloatingChat meId={me.user.id} hideBubbles={open || (phone && aiOpen)} max={layout.max} shift={layout.shift} />

      <div aria-hidden className={cn('pointer-events-none fixed inset-0 z-40 bg-chrome/75 transition-opacity duration-200 ease-out motion-reduce:transition-none', open ? 'opacity-100' : 'opacity-0')} />
      <DropdownMenu open={open} onOpenChange={setOpen}>
        <DropdownMenuTrigger asChild>
          <button
            ref={button}
            type="button"
            aria-label={count > 0 ? t('utility.openUnread', { count }) : t('utility.open')}
            title={open ? undefined : t('utility.open')}
            className={cn(
              'fixed right-4 bottom-20 flex size-14 cursor-pointer items-center justify-center rounded-full border-2 border-canvas bg-primary text-on-primary transition-[transform,background-color,opacity] duration-200 ease-out hover:scale-105 hover:bg-primary-deep focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:outline-none motion-reduce:transition-none md:right-6',
              open ? 'z-50' : 'z-40',
              busy && 'invisible opacity-0',
            )}
          >
            <LayoutGrid aria-hidden size={24} className={cn('absolute transition-[transform,opacity] duration-200 ease-out motion-reduce:transition-none', open && 'rotate-90 opacity-0')} />
            <X aria-hidden size={24} className={cn('absolute transition-[transform,opacity] duration-200 ease-out motion-reduce:transition-none', !open && '-rotate-90 opacity-0')} />
            {count > 0 && !open && <CountBadge value={count} />}
          </button>
        </DropdownMenuTrigger>
        {/* The menu's box lies over the button and lets clicks through; only the tools in it take them */}
        <DropdownMenuContent
          side="top"
          align="end"
          sideOffset={-BUTTON}
          avoidCollisions={false}
          loop
          aria-label={t('utility.open')}
          // The tool opens only once the menu has gone, so the two never compete for the focus
          onCloseAutoFocus={(event) => {
            event.preventDefault()
            button.current?.focus()
            picked.current?.open()
            picked.current = null
          }}
          style={{ width: BOX, height: BOX }}
          className="pointer-events-none! max-h-none overflow-visible border-0 bg-transparent p-0 duration-200 ease-out data-[state=closed]:animate-none motion-reduce:animate-none"
        >
          {fanOffsets(tools.length).map(({ left, up }, index) => (
            <ToolButton
              key={tools[index].key}
              tool={tools[index]}
              left={left}
              up={up}
              labelAbove={left === 0}
              onPick={() => {
                picked.current = tools[index]
              }}
            />
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
    </>
  )
}

/** One tool of the fan, sliding out from under the button, its name beside it so touch screens show it too. */
function ToolButton({ tool, left, up, labelAbove, onPick }: { tool: Tool; left: number; up: number; labelAbove: boolean; onPick: () => void }) {
  const Icon = tool.icon
  const edge = (BUTTON - TOOL_SIZE) / 2
  return (
    <DropdownMenuItem
      onSelect={onPick}
      aria-label={tool.count > 0 ? t('utility.toolUnread', { name: tool.label, count: tool.count }) : tool.label}
      style={{ right: left + edge, bottom: up + edge }}
      className="group/tool pointer-events-auto absolute size-12 cursor-pointer rounded-full p-0 focus:bg-transparent"
    >
      {/* Only what is drawn slides, and it takes no presses: the place to press is where the tool ends up
          from the start, so a second press on the button never lands on a tool still on its way out */}
      <span
        style={{ '--tw-enter-translate-x': `${left}px`, '--tw-enter-translate-y': `${up}px` } as CSSProperties}
        className={cn(
          'pointer-events-none relative flex size-full items-center justify-center rounded-full border-2 border-primary duration-200 ease-out animate-in fade-in-0 zoom-in-50 group-focus/tool:ring-2 group-focus/tool:ring-primary group-focus/tool:ring-offset-2 group-focus/tool:ring-offset-canvas motion-reduce:animate-none',
          tool.filled ? 'bg-primary group-focus/tool:bg-primary-deep' : 'bg-canvas group-focus/tool:bg-band-blue',
        )}
      >
        <Icon aria-hidden className={cn('size-5.5', tool.filled ? 'text-on-primary!' : 'text-primary!')} />
        {tool.count > 0 && <CountBadge value={tool.count} />}
      </span>
      <span
        aria-hidden
        className={cn(
          'absolute animate-in rounded-sm border border-band bg-canvas px-2 py-0.5 text-caption font-medium whitespace-nowrap text-ink duration-200 ease-out fade-in-0 group-focus/tool:border-primary motion-reduce:animate-none',
          labelAbove ? 'right-0 bottom-full mb-2' : 'top-1/2 right-full mr-2 -translate-y-1/2',
        )}
      >
        {tool.label}
      </span>
    </DropdownMenuItem>
  )
}
