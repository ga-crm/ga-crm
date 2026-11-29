import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { MessageList } from '../components/chat/MessageList'
import { DataTable } from '../components/DataTable'
import { Alert, Button, Card, Dialog, DialogBody, DialogFooter, EmptyState, FilterBand, Notice, PageHeader, Pagination, SearchInput, Spinner } from '../components/ui'
import { formatDateTime, t } from '../i18n'
import { errorMessage } from '../lib/api'
import { queries } from '../lib/queries'
import type { ChatReviewItem } from '../lib/types'
import { useListSearch } from '../lib/useListSearch'
import { useUrlState } from '../lib/useUrlState'

/** K3: reading a conversation is audited on the server; the dialog says so before showing it. */
function ReviewDialog({ item, onClose }: { item: ChatReviewItem | null; onClose: () => void }) {
  const read = useQuery({ ...queries.chatReviewMessages(item?.id ?? ''), enabled: !!item })
  return (
    <Dialog title={item ? (item.title ?? item.memberNames.join(', ')) : ''} open={!!item} onClose={onClose} size="xl">
      <DialogBody>
        <Notice>{t('chatReview.audited')}</Notice>
        <div className="mt-3 h-[min(60dvh,32rem)] overflow-y-auto rounded-md border border-band p-3">
          {read.isPending && <Spinner />}
          {read.isError && <Alert>{errorMessage(read.error)}</Alert>}
          {read.data && (
            <>
              {read.data.hasMore && <p className="mb-2 text-center text-caption text-ink-meta">{t('chatReview.latestOnly')}</p>}
              <MessageList messages={read.data.items} members={read.data.conversation.members} meId={null} group />
            </>
          )}
        </div>
      </DialogBody>
      <DialogFooter>
        <Button variant="secondary" onClick={onClose}>
          {t('common.close')}
        </Button>
      </DialogFooter>
    </Dialog>
  )
}

/** K3 (decided 14/11/2026): the GA head can list every conversation of the GA and read one, audited. */
export function ChatReviewPage() {
  const url = useUrlState()
  const search = useListSearch(url)
  const params = { page: url.page, pageSize: url.pageSize, q: search.committed }
  const list = useQuery(queries.chatReview(params))
  const [viewing, setViewing] = useState<ChatReviewItem | null>(null)

  return (
    <>
      <PageHeader title={t('chatReview.title')} subtitle={t('chatReview.subtitle')} />
      <FilterBand>
        <SearchInput value={search.input} onValueChange={search.onChange} label={t('chatReview.search')} placeholder={t('chatReview.search')} className="sm:max-w-md" />
      </FilterBand>
      <Card>
        {list.isPending && <Spinner />}
        {list.isError && <Alert>{errorMessage(list.error)}</Alert>}
        {list.data && list.data.items.length === 0 && <EmptyState>{search.committed ? t('chatReview.noMatch') : t('chatReview.empty')}</EmptyState>}
        {list.data && list.data.items.length > 0 && (
          <>
            <DataTable<ChatReviewItem>
              rows={list.data.items}
              rowKey="id"
              loading={list.isPlaceholderData}
              minWidth={640}
              columns={[
                {
                  key: 'conversation',
                  title: t('chatReview.conversation'),
                  width: 280,
                  render: (_value, item) => (
                    <>
                      <p className="truncate font-medium text-ink" title={item.title ?? undefined}>
                        {item.kind === 'GROUP' ? item.title : t('chatReview.direct')}
                      </p>
                      <p className="truncate text-ink-meta" title={item.memberNames.join(', ')}>
                        {item.memberNames.join(', ')}
                      </p>
                    </>
                  ),
                },
                { key: 'messages', title: t('chatReview.messages'), width: 112, className: 'tabular-nums', render: (_value, item) => item.messages },
                { key: 'last', title: t('chatReview.last'), width: 160, className: 'whitespace-nowrap text-ink-meta', render: (_value, item) => formatDateTime(item.lastMessageAt) },
                {
                  key: 'actions',
                  title: <span className="sr-only">{t('common.actions')}</span>,
                  width: 96,
                  fixed: 'right',
                  render: (_value, item) => (
                    <Button variant="ghost" onClick={() => setViewing(item)}>
                      {t('chatReview.read')}
                    </Button>
                  ),
                },
              ]}
            />
            <Pagination page={list.data.page} pageSize={list.data.pageSize} total={list.data.total} onPage={(page) => url.set({ page }, { push: true })} onPageSize={(pageSize) => url.set({ pageSize, page: null })} />
          </>
        )}
      </Card>
      <ReviewDialog item={viewing} onClose={() => setViewing(null)} />
    </>
  )
}
