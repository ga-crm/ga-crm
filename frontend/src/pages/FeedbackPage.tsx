import { useQuery } from '@tanstack/react-query'
import { DataTable } from '../components/DataTable'
import { FeedbackDetail, FeedbackThumbs } from '../components/FeedbackDetail'
import { Alert, Button, Card, ClearFilters, Dialog, EmptyState, FilterBand, FilterField, PageHeader, Pagination, Select, Spinner, TruncatedText } from '../components/ui'
import { formatDateTime, t } from '../i18n'
import { errorMessage } from '../lib/api'
import { fitColumn } from '../lib/columnWidth'
import { FEEDBACK, FEEDBACK_KINDS, feedbackKindStatus } from '../lib/feedback'
import { queries } from '../lib/queries'
import { statusCell } from '../lib/statusCell'
import type { FeedbackItem } from '../lib/types'
import { usePrefetchNextPage } from '../lib/usePrefetchNextPage'
import { useLeaveEmptyPage, useUrlState } from '../lib/useUrlState'

/**
 * Decided 17/12/2026 (owner): "Góp ý cải thiện". What people of the GA wrote about the platform,
 * newest first, for the GA director only; the sender is always named.
 */
export function FeedbackPage() {
  const url = useUrlState()
  const kind = url.oneOf('kind', FEEDBACK_KINDS)
  const params = { page: url.page, pageSize: url.pageSize, ...(kind && { kind }) }
  const feedback = useQuery(queries.feedback(params))
  usePrefetchNextPage(queries.feedback, params, feedback.data)
  useLeaveEmptyPage(url, feedback.data?.items.length)
  const items = feedback.data?.items ?? []
  // The open feedback is kept in the URL; one no longer on the page closes
  const opened = items.find((item) => item.id === url.get('open')) ?? null

  return (
    <>
      <PageHeader title={t('feedback.listTitle')} subtitle={t('feedback.listSubtitle')} />
      <FilterBand className="flex flex-col gap-2 sm:flex-row sm:items-end">
        <FilterField label={t('feedback.kindLabel')} className="sm:w-56 sm:flex-none">
          <Select value={kind} onChange={(event) => url.set({ kind: event.target.value || null, page: null })}>
            <option value="">{t('feedback.allKinds')}</option>
            {FEEDBACK_KINDS.map((value) => (
              <option key={value} value={value}>
                {feedbackKindStatus(value).label}
              </option>
            ))}
          </Select>
        </FilterField>
        <ClearFilters active={!!kind} onClear={() => url.set({ kind: null, page: null })} />
      </FilterBand>
      <Card>
        {feedback.isPending && <Spinner />}
        {feedback.isError && <Alert>{errorMessage(feedback.error)}</Alert>}
        {feedback.data && items.length === 0 && <EmptyState>{t(kind ? 'feedback.emptyKind' : 'feedback.empty')}</EmptyState>}
        {feedback.data && items.length > 0 && (
          <>
            <DataTable<FeedbackItem>
              rows={items}
              rowKey="id"
              minWidth={1000}
              loading={feedback.isPlaceholderData}
              columns={[
                {
                  key: 'sentAt',
                  title: t('feedback.sentAt'),
                  width: fitColumn(items.map((item) => formatDateTime(item.createdAt)), { extra: 8 }),
                  fixed: 'left',
                  className: 'whitespace-nowrap tabular-nums',
                  render: (_value, item) => formatDateTime(item.createdAt),
                },
                {
                  key: 'sender',
                  title: t('feedback.sender'),
                  width: fitColumn(items.flatMap((item) => [item.author.name, item.author.agentCode])),
                  render: (_value, item) => (
                    <>
                      <span className="block whitespace-nowrap text-ink">{item.author.name}</span>
                      {item.author.agentCode && <span className="block text-caption text-ink-meta tabular-nums">{item.author.agentCode}</span>}
                    </>
                  ),
                },
                {
                  key: 'kind',
                  title: t('feedback.kindLabel'),
                  width: fitColumn(FEEDBACK_KINDS.map((value) => feedbackKindStatus(value).label as string), { extra: 24 }),
                  ...statusCell<FeedbackItem>((item) => feedbackKindStatus(item.kind)),
                },
                {
                  key: 'body',
                  title: t('feedback.bodyLabel'),
                  width: 320,
                  // The screen it was sent from reads under the text
                  render: (_value, item) => (
                    <>
                      <TruncatedText text={item.body} />
                      {item.page && <span className="block truncate text-caption text-ink-meta">{t('feedback.fromPage', { page: item.page })}</span>}
                    </>
                  ),
                },
                {
                  key: 'images',
                  title: t('feedback.images'),
                  width: 36 * FEEDBACK.images + 6 * (FEEDBACK.images - 1) + 36,
                  render: (_value, item) => (item.images.length > 0 ? <FeedbackThumbs item={item} onOpen={(image) => url.set({ open: item.id, image }, { push: true })} /> : <span className="text-ink-meta">-</span>),
                },
                {
                  key: 'actions',
                  width: 96,
                  fixed: 'right',
                  render: (_value, item) => (
                    <span className="flex justify-end">
                      <Button variant="ghost" onClick={() => url.set({ open: item.id }, { push: true })}>
                        {t('feedback.view')}
                      </Button>
                    </span>
                  ),
                },
              ]}
            />
            <Pagination page={feedback.data.page} pageSize={feedback.data.pageSize} total={feedback.data.total} onPage={url.setPage} onPageSize={url.setPageSize} />
          </>
        )}
      </Card>
      <Dialog title={t('feedback.detailTitle')} size={opened && opened.images.length > 0 ? 'xl' : 'lg'} open={!!opened} onClose={() => url.set({ open: null, image: null })}>
        {opened && <FeedbackDetail item={opened} imageId={url.get('image') || null} onShow={(image) => url.set({ image })} onClose={() => url.set({ open: null, image: null })} />}
      </Dialog>
    </>
  )
}
