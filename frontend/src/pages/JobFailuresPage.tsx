import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { RefreshCw } from 'lucide-react'
import { useEffect, useState } from 'react'
import { DataTable } from '../components/DataTable'
import { Alert, Badge, Button, Card, ClearFilters, ConfirmDialog, EmptyState, FilterBand, FilterField, PageHeader, Pagination, Select, Spinner, TruncatedText } from '../components/ui'
import type { BadgeTone } from '../components/ui'
import { formatDateTime, t, tDynamic } from '../i18n'
import { api, errorMessage } from '../lib/api'
import { keys, queries } from '../lib/queries'
import { toast } from '../lib/toast'
import type { JobFailure } from '../lib/types'
import { useLeaveEmptyPage, useUrlState } from '../lib/useUrlState'

/** The queues of backend/src/core/queue/queues.ts, in the order of section 8.1. */
const QUEUES = ['notifications', 'reminders', 'ai', 'maintenance', 'imports', 'outbox'] as const

/** How long after a retry the list is read again, so the worker's outcome shows without a click. */
const OUTCOME_DELAY_MS = 2_500

const queueLabel = (queue: string) => tDynamic(`jobFailures.queueName.${queue}`, queue)

const STATE_TONES: Record<NonNullable<JobFailure['retry']>['status'], BadgeTone> = {
  PENDING: 'info',
  RETRIED: 'success',
  GONE: 'muted',
  FAILED_AGAIN: 'danger',
}

/** Where the last retry stands, or why the job cannot run again. */
function RetryCell({ failure }: { failure: JobFailure }) {
  if (failure.retry)
    return (
      <span className="flex min-w-0 flex-col items-start gap-0.5">
        <Badge tone={STATE_TONES[failure.retry.status]}>{tDynamic(`jobFailures.state.${failure.retry.status}`, failure.retry.status)}</Badge>
        <span className="whitespace-nowrap text-ink-meta">{t('jobFailures.stateAt', { at: formatDateTime(failure.retry.doneAt ?? failure.retry.requestedAt) })}</span>
      </span>
    )
  if (failure.retryRefusal) return <span className="text-ink-meta">{tDynamic(`jobFailures.refusal.${failure.retryRefusal}`, '')}</span>
  return null
}

/** Section 8.2: background jobs that failed for good, for the Platform Admin to see and run again. */
export function JobFailuresPage() {
  const queryClient = useQueryClient()
  const url = useUrlState()
  const queue = url.oneOf('queue', QUEUES)
  const params = { page: url.page, pageSize: url.pageSize, queue }
  // No next-page prefetch: every read of this list is a cross-tenant read the server audits
  const failures = useQuery(queries.jobFailures(params))
  useLeaveEmptyPage(url, failures.data?.items.length)
  const [confirming, setConfirming] = useState<JobFailure | null>(null)
  const refresh = () => queryClient.invalidateQueries({ queryKey: keys.jobFailures })

  // The worker settles a retry about a second later; read the list once more after that
  const [retriedAt, setRetriedAt] = useState(0)
  useEffect(() => {
    if (!retriedAt) return
    const timer = setTimeout(() => void queryClient.invalidateQueries({ queryKey: keys.jobFailures }), OUTCOME_DELAY_MS)
    return () => clearTimeout(timer)
  }, [retriedAt, queryClient])

  const retry = useMutation({
    mutationFn: (failure: JobFailure) => api.post(`/platform/job-failures/${failure.id}/retry`),
    onSuccess: async (_, failure) => {
      await refresh()
      toast.success(t('toast.jobRetryRequested', { job: failure.jobId }), t('toast.jobRetryRequestedDetail'))
      setConfirming(null)
      setRetriedAt(Date.now())
    },
  })

  return (
    <>
      <PageHeader
        title={t('jobFailures.title')}
        subtitle={t('jobFailures.subtitle')}
        action={
          <Button variant="secondary" disabled={failures.isFetching} onClick={() => void refresh()}>
            <RefreshCw size={16} aria-hidden />
            {t('jobFailures.refresh')}
          </Button>
        }
      />
      <FilterBand className="flex flex-col gap-3 sm:flex-row sm:items-end">
        <FilterField label={t('jobFailures.queue')} className="sm:w-60 sm:flex-none">
          <Select value={queue} onChange={(event) => url.set({ queue: event.target.value, page: null })}>
            <option value="">{t('jobFailures.allQueues')}</option>
            {QUEUES.map((value) => (
              <option key={value} value={value}>
                {queueLabel(value)}
              </option>
            ))}
          </Select>
        </FilterField>
        <ClearFilters active={!!queue} onClear={() => url.set({ queue: null, page: null })} />
      </FilterBand>
      <Card>
        {failures.isPending && <Spinner />}
        {failures.isError && <Alert className="m-4">{errorMessage(failures.error)}</Alert>}
        {failures.data && failures.data.items.length === 0 && <EmptyState>{t(queue ? 'jobFailures.emptyQueue' : 'jobFailures.empty')}</EmptyState>}
        {failures.data && failures.data.items.length > 0 && (
          <>
            <DataTable<JobFailure>
              rows={failures.data.items}
              rowKey="id"
              loading={failures.isPlaceholderData}
              minWidth={1300}
              columns={[
                {
                  key: 'lastFailedAt',
                  title: t('jobFailures.lastFailedAt'),
                  width: 140,
                  fixed: 'left',
                  className: 'whitespace-nowrap',
                  render: (_value, failure) => <span title={t('jobFailures.firstFailedAt', { at: formatDateTime(failure.firstFailedAt) })}>{formatDateTime(failure.lastFailedAt)}</span>,
                },
                { key: 'queue', title: t('jobFailures.queue'), width: 120, ellipsis: true, render: (_value, failure) => <span title={failure.queue}>{queueLabel(failure.queue)}</span> },
                {
                  key: 'job',
                  title: t('jobFailures.job'),
                  width: 200,
                  render: (_value, failure) => (
                    <span className="flex min-w-0 flex-col">
                      <TruncatedText text={failure.jobName} className="font-medium text-ink" />
                      <TruncatedText text={failure.scheduled ? t('jobFailures.scheduled') : failure.jobId} className="text-ink-meta" />
                    </span>
                  ),
                },
                {
                  key: 'tenant',
                  title: t('jobFailures.tenant'),
                  width: 160,
                  render: (_value, failure) =>
                    failure.tenant ? (
                      <span className="flex min-w-0 flex-col">
                        <TruncatedText text={failure.tenant.gaCode} className="text-ink" />
                        <TruncatedText text={failure.tenant.name} className="text-ink-meta" />
                      </span>
                    ) : (
                      <span className="text-ink-meta">{t('jobFailures.noTenant')}</span>
                    ),
                },
                {
                  key: 'error',
                  title: t('jobFailures.error'),
                  width: 260,
                  render: (_value, failure) => (
                    <span className="flex min-w-0 flex-col">
                      <TruncatedText text={failure.errorCode ? `${failure.errorClass} · ${failure.errorCode}` : failure.errorClass} className="text-ink" />
                      <TruncatedText text={failure.message} className="text-ink-meta" />
                    </span>
                  ),
                },
                {
                  key: 'attempts',
                  title: t('jobFailures.attempts'),
                  width: 140,
                  render: (_value, failure) => (
                    <span className="flex min-w-0 flex-col whitespace-nowrap">
                      <span className="text-ink">{t('jobFailures.attemptsValue', { attempts: failure.attempts })}</span>
                      <span className="text-ink-meta">{t('jobFailures.failuresValue', { failures: failure.failures })}</span>
                    </span>
                  ),
                },
                { key: 'retryState', title: t('jobFailures.retryColumn'), width: 170, render: (_value, failure) => <RetryCell failure={failure} /> },
                {
                  key: 'actions',
                  title: t('common.actions'),
                  width: 110,
                  fixed: 'right',
                  render: (_value, failure) => (
                    <Button variant="ghost" disabled={!failure.canRetry} onClick={() => setConfirming(failure)}>
                      {t('jobFailures.retry')}
                    </Button>
                  ),
                },
              ]}
            />
            <Pagination page={failures.data.page} pageSize={failures.data.pageSize} total={failures.data.total} onPage={url.setPage} onPageSize={url.setPageSize} />
          </>
        )}
      </Card>

      <ConfirmDialog
        message={confirming ? t('jobFailures.confirmRetry', { job: confirming.jobId, queue: queueLabel(confirming.queue) }) : null}
        pending={retry.isPending}
        error={retry.isError ? errorMessage(retry.error) : undefined}
        onConfirm={() => confirming && retry.mutate(confirming)}
        onClose={() => {
          setConfirming(null)
          retry.reset()
        }}
      />
    </>
  )
}
