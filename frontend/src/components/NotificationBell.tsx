import { useQuery } from '@tanstack/react-query'
import { Bell } from 'lucide-react'
import { useState } from 'react'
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

/** The panel is as tall as the window, so it lists more than a dropdown did. */
const LATEST = 20

/** NTF-1: the bell in the global bar, with the unread count and the latest notifications. */
export function NotificationBell({ signals }: { /** Decided 16/12/2026 (owner): hovering the count opens its work card. */ signals: WorkSignals }) {
  const [open, setOpen] = useState(false)
  const [now, setNow] = useState(() => Date.now())
  const unread = useQuery(queries.notificationsUnread())
  // Decided 16/12/2026 (owner): the panel filters by group; it starts on all of them each time
  const [group, setGroup] = useState<NoticeGroup | ''>('')
  const latest = useQuery({ ...queries.notifications({ pageSize: LATEST, group: group || undefined }), enabled: open })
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
      <div className="px-4 pt-3">
        <NoticeGroupFilter value={group} onChange={setGroup} unread={latest.data?.unreadByGroup} />
      </div>
      {latest.isPending && <Spinner />}
      {latest.data && latest.data.items.length === 0 && <p className="px-5 py-8 text-center text-caption text-ink-meta">{group ? t('notification.emptyGroup') : t('notification.empty')}</p>}
      {/* Rows inset from the edge, each its own rounded hover target, like the macOS Notification Centre */}
      {latest.data && (
        <NotificationList
          dense
          items={latest.data.items}
          now={now}
          onOpen={(item) => {
            setOpen(false)
            actions.open(item)
          }}
        />
      )}
    </SidePanel>
    <NoticeQuickView item={actions.viewing} onClose={actions.closeView} />
    </>
  )
}
