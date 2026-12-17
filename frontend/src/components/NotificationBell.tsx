import { useInfiniteQuery, useQuery } from '@tanstack/react-query'
import { Bell, Loader2 } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { t } from '../i18n'
import { queries } from '../lib/queries'
import type { NoticeGroup } from '../lib/types'
import { useNotificationActions } from '../lib/useNotificationOpen'
import { HEADER_COUNT } from '../lib/workKinds'
import type { WorkSignals } from '../lib/workSignals'
import { NoticeQuickView } from './NoticeQuickView'
import { NoticeGroupFilter, NotificationList } from './NotificationList'
import { SidePanel } from './SidePanel'
import { WorkHoverCard } from './WorkCard'
import { Button, Spinner } from './ui'

/** One page of the panel's list; the next loads as the list nears its end (decided 18/12/2026). */
const PAGE = 20

/** NTF-1: the bell in the global bar, with the unread count and the latest notifications. */
export function NotificationBell({ signals }: { /** Decided 16/12/2026 (owner): hovering the count opens its work card. */ signals: WorkSignals }) {
  const [open, setOpen] = useState(false)
  const [now, setNow] = useState(() => Date.now())
  const unread = useQuery(queries.notificationsUnread())
  // Decided 16/12/2026 (owner): the panel filters by group; it starts on all of them each time
  const [group, setGroup] = useState<NoticeGroup | ''>('')
  const latest = useInfiniteQuery({ ...queries.notificationFeed(group || undefined, PAGE), enabled: open })
  const items = latest.data?.pages.flatMap((page) => page.items) ?? []
  const first = latest.data?.pages[0]
  const actions = useNotificationActions()
  const count = unread.data?.unread ?? 0

  return (
    <>
    <SidePanel
      open={open}
      onOpenChange={(next) => {
        if (next) {
          setNow(Date.now())
          setGroup('')
        }
        setOpen(next)
      }}
      title={t('notification.title')}
      description={count > 0 ? t('notification.unreadSummary', { count }) : undefined}
      action={
        <Button variant="ghost" disabled={count === 0 || actions.pending} onClick={actions.readAll} className="flex-none">
          {t('notification.readAll')}
        </Button>
      }
      trigger={
        <button
          type="button"
          aria-label={count > 0 ? t('notification.bellUnread', { count }) : t('notification.bell')}
          className="relative flex size-11 cursor-pointer items-center justify-center rounded-md text-ink-nav hover:bg-band hover:text-ink"
        >
          <Bell aria-hidden size={20} />
          {count > 0 && (
            <WorkHoverCard
              kind="notifications"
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
        </button>
      }
      footer={
        <Link to="/notifications" onClick={() => setOpen(false)} className="flex min-h-11 items-center justify-center rounded-md px-3 text-caption font-medium text-primary hover:bg-band">
          {t('notification.seeAll')}
        </Link>
      }
    >
      {/* Decided 18/12/2026 (owner): the filter stays at the top while the notices scroll under it */}
      <div className="sticky top-0 z-10 border-b border-band bg-canvas px-4 py-3">
        <NoticeGroupFilter value={group} onChange={setGroup} unread={first?.unreadByGroup} />
      </div>
      {latest.isPending && <Spinner />}
      {latest.data && items.length === 0 && <p className="px-5 py-8 text-center text-caption text-ink-meta">{group ? t('notification.emptyGroup') : t('notification.empty')}</p>}
      {/* Rows inset from the edge, each its own rounded hover target, like the macOS Notification Centre */}
      {latest.data && (
        <NotificationList
          dense
          items={items}
          now={now}
          onOpen={(item) => {
            setOpen(false)
            actions.open(item)
          }}
        />
      )}
      {latest.data && items.length > 0 && (
        <MoreOnScroll hasMore={!!latest.hasNextPage} loading={latest.isFetchingNextPage} onMore={() => void latest.fetchNextPage()} />
      )}
    </SidePanel>
    <NoticeQuickView item={actions.viewing} onClose={actions.closeView} />
    </>
  )
}

/**
 * Decided 18/12/2026 (owner): the end of the panel's list. Coming into view, it loads the next page and
 * shows a spinner; once everything is shown, it says so.
 */
function MoreOnScroll({ hasMore, loading, onMore }: { hasMore: boolean; loading: boolean; onMore: () => void }) {
  const end = useRef<HTMLDivElement>(null)
  const more = useRef(onMore)
  useEffect(() => {
    more.current = onMore
  })
  useEffect(() => {
    const node = end.current
    if (!node || !hasMore || loading) return
    // Starts a little before the end, so the next page is there by the time the list reaches it
    const watcher = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) more.current()
    }, { rootMargin: '0px 0px 240px 0px' })
    watcher.observe(node)
    return () => {
      watcher.disconnect()
    }
  }, [hasMore, loading])
  return (
    <div ref={end} className="flex min-h-12 items-center justify-center px-4 pb-4 text-caption text-ink-meta">
      {loading ? (
        <span role="status" className="flex items-center gap-2">
          <Loader2 aria-hidden size={16} className="animate-spin motion-reduce:animate-none" />
          {t('notification.loadingMore')}
        </span>
      ) : (
        !hasMore && t('notification.allShown')
      )}
    </div>
  )
}
