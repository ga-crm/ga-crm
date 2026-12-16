import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Alert, Button, Card, Container, EmptyState, PageHeader, Pagination, Spinner, TabBar } from '../components/ui'
import { t } from '../i18n'
import type { MessageKey } from '../i18n'
import { errorMessage } from '../lib/api'
import { queries } from '../lib/queries'
import { NOTICE_GROUPS } from '../lib/types'
import type { NoticeGroup } from '../lib/types'
import { NoticeQuickView } from '../components/NoticeQuickView'
import { NoticeGroupFilter, NotificationList } from '../components/NotificationList'
import { useNotificationActions } from '../lib/useNotificationOpen'
import { usePrefetchNextPage } from '../lib/usePrefetchNextPage'
import { useUrlState } from '../lib/useUrlState'

const VIEWS = ['all', 'unread'] as const

/** Section 17.12 + NTF-1: every notification of the person, newest first. */
export function NotificationsPage() {
  const url = useUrlState()
  const view = url.oneOf('view', VIEWS) || 'all'
  // Decided 16/12/2026 (owner): one group of notices, kept in the URL like the other filters
  const group = url.oneOf('group', NOTICE_GROUPS) as NoticeGroup | ''
  const params = { page: url.page, pageSize: url.pageSize, ...(view === 'unread' && { unreadOnly: 'true' }), ...(group && { group }) }
  const list = useQuery(queries.notifications(params))
  usePrefetchNextPage(queries.notifications, params, list.data)
  const actions = useNotificationActions()
  const [now] = useState(() => Date.now())

  return (
    <>
      <PageHeader
        title={t('notification.title')}
        action={
          <Button variant="secondary" disabled={!list.data || list.data.unread === 0 || actions.pending} onClick={actions.readAll}>
            {t('notification.readAll')}
          </Button>
        }
      />
      <Container className="flex-none">
        <div className="flex items-start gap-2">
          <TabBar
            label={t('notification.title')}
            value={view}
            onValueChange={(key) => url.set({ view: key === 'all' ? null : key, page: null })}
            items={VIEWS.map((key) => ({
              value: key,
              label: `${t(`notification.view.${key}` as MessageKey)}${key === 'unread' && list.data ? ` (${list.data.unread})` : ''}`,
            }))}
          />
          <Link to="/settings/notifications" className="ml-auto flex-none pt-1.5 text-caption text-primary hover:underline">
            {t('notification.settingsLink')}
          </Link>
        </div>
        <div className="pb-3">
          <NoticeGroupFilter wide value={group} onChange={(next) => url.set({ group: next || null, page: null })} unread={list.data?.unreadByGroup} />
        </div>
      </Container>
      <Card>
        <div className="min-h-0 flex-1 overflow-y-auto px-4">
          {list.isPending && <Spinner />}
          {list.isError && <Alert className="m-4">{errorMessage(list.error)}</Alert>}
          {list.data && list.data.items.length === 0 && <EmptyState>{group ? t('notification.emptyGroup') : view === 'unread' ? t('notification.emptyUnread') : t('notification.emptyAll')}</EmptyState>}
          {list.data && <NotificationList items={list.data.items} now={now} onOpen={actions.open} />}
        </div>
        {list.data && list.data.total > 0 && <Pagination page={list.data.page} pageSize={list.data.pageSize} total={list.data.total} onPage={url.setPage} onPageSize={url.setPageSize} />}
      </Card>
      <NoticeQuickView item={actions.viewing} onClose={actions.closeView} />
    </>
  )
}
