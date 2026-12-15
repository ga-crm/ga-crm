import { useQuery } from '@tanstack/react-query'
import { MessageCircle } from 'lucide-react'
import { Link } from 'react-router-dom'
import { t } from '../../i18n'
import { queries } from '../../lib/queries'
import { HEADER_COUNT } from '../../lib/workKinds'
import type { WorkSignals } from '../../lib/workSignals'
import { WorkHoverCard } from '../WorkCard'

/** C2: the chat icon in the global bar, with unread messages of conversations that are not muted. */
export function ChatButton({ signals }: { /** Decided 16/12/2026 (owner): hovering the count opens its work card. */ signals: WorkSignals }) {
  const unread = useQuery(queries.chatUnread())
  const count = unread.data?.unread ?? 0
  return (
    <Link
      to="/chat"
      aria-label={count > 0 ? t('chat.iconUnread', { count }) : t('chat.icon')}
      className="relative flex size-11 items-center justify-center rounded-md text-ink-nav hover:bg-band hover:text-ink"
    >
      <MessageCircle aria-hidden size={20} />
      {count > 0 && (
        <WorkHoverCard
              kind="chat"
              signals={signals}
              // The count sits high on the icon: the card opens below the header, level with the tiles' cards
              sideOffset={24}
              trigger={(show) => (
                <span aria-hidden onClick={() => show(false)} className={HEADER_COUNT}>
                  {count > 99 ? '99+' : count}
                </span>
              )}
            />
      )}
    </Link>
  )
}
