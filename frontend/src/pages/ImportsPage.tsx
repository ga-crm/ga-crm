import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { hasPermission } from '../auth/access'
import { useMe } from '../auth/useMe'
import { Alert, Button, Card, ClearFilters, EmptyState, FilterBand, FilterField, Notice, PageHeader, Pagination, Select, Spinner } from '../components/ui'
import { DataTable } from '../components/DataTable'
import type { BadgeTone } from '../components/ui'
import { formatDateTime, t, tDynamic } from '../i18n'
import { errorMessage } from '../lib/api'
import { importKind } from '../lib/importLabels'
import { queries } from '../lib/queries'
import type { ImportSummary } from '../lib/types'
import { usePrefetchNextPage } from '../lib/usePrefetchNextPage'
import { useLeaveEmptyPage, useUrlState } from '../lib/useUrlState'
import { badgeStatus, statusCell } from '../lib/statusCell'

const STATUS_TONES: Record<string, BadgeTone> = {
  PARSING: 'muted',
  VALIDATED: 'warning',
  COMMITTING: 'info',
  COMMITTED: 'success',
  FAILED: 'muted',
  // Decided 11/12/2026
  PENDING_REVIEW: 'warning',
  REJECTED: 'danger',
  REVERTED: 'muted',
}

/** Decided 11/12/2026: the statuses the history can be narrowed to, waiting for review first. */
const STATUSES = ['PENDING_REVIEW', 'VALIDATED', 'COMMITTING', 'COMMITTED', 'REJECTED', 'REVERTED', 'FAILED'] as const
const KINDS = ['LEADS', 'SUCCESS'] as const


/** IMP-12. Each "Dữ liệu" screen starts its own imports (decided 30/11/2026), so this one only lists them. */
export function ImportsPage() {
  const { data: me } = useMe()
  const url = useUrlState()
  const showAll = hasPermission(me, 'imports.view_all')
  const status = url.oneOf('status', STATUSES)
  const kind = url.oneOf('kind', KINDS)
  const uploaders = useQuery({ ...queries.importUploaders(), enabled: showAll })
  // Decided 11/12/2026: the GA director and Admin narrow the history to one uploader
  const userId = showAll && uploaders.data?.items.some((item) => item.id === url.get('user')) ? url.get('user') : ''
  const params = { page: url.page, pageSize: url.pageSize, ...(status && { status }), ...(kind && { kind }), ...(userId && { userId }) }
  const imports = useQuery(queries.imports(params))
  usePrefetchNextPage(queries.imports, params, imports.data)
  useLeaveEmptyPage(url, imports.data?.items.length)
  const pending = imports.data?.pendingReview ?? 0

  return (
    <>
      <PageHeader title={t('imports.historyTitle')} subtitle={t(showAll ? 'imports.historyAll' : 'imports.historyOwn')} />
      {pending > 0 && status !== 'PENDING_REVIEW' && (
        <div className="w-full flex-none px-4 pb-3 md:px-6">
          <Notice>
            <span className="flex flex-wrap items-center gap-3">
              {t('imports.pendingCount', { count: pending })}
              <Button variant="secondary" onClick={() => url.set({ status: 'PENDING_REVIEW', kind: null, user: null, page: null }, { push: true })}>
                {t('imports.showPending')}
              </Button>
            </span>
          </Notice>
        </div>
      )}
      <FilterBand className="flex flex-col gap-3 sm:flex-row sm:items-end">
        <FilterField label={t('imports.filterStatus')} className="sm:w-56 sm:flex-none">
          <Select value={status} onChange={(event) => url.set({ status: event.target.value || null, page: null })}>
            <option value="">{t('imports.allStatuses')}</option>
            {STATUSES.map((value) => (
              <option key={value} value={value}>
                {value === 'PENDING_REVIEW' && pending > 0 ? t('imports.statusWithCount', { status: tDynamic(`imports.status.${value}`, value), count: pending }) : tDynamic(`imports.status.${value}`, value)}
              </option>
            ))}
          </Select>
        </FilterField>
        <FilterField label={t('imports.filterKind')} className="sm:w-48 sm:flex-none">
          <Select value={kind} onChange={(event) => url.set({ kind: event.target.value || null, page: null })}>
            <option value="">{t('imports.allKinds')}</option>
            <option value="LEADS">{t('imports.kind.LEADS')}</option>
            <option value="SUCCESS">{t('imports.kind.SUCCESS')}</option>
          </Select>
        </FilterField>
        {showAll && (
          <FilterField label={t('imports.uploader')} className="sm:w-64 sm:flex-none">
            <Select value={userId} onChange={(event) => url.set({ user: event.target.value || null, page: null })}>
              <option value="">{t('imports.allUploaders')}</option>
              {uploaders.data?.items.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            </Select>
          </FilterField>
        )}
        <ClearFilters active={!!(status || kind || userId)} onClear={() => url.set({ status: null, kind: null, user: null, page: null })} />
      </FilterBand>
      <Card>
        {imports.isPending && <Spinner />}
        {imports.isError && <Alert className="m-4">{errorMessage(imports.error)}</Alert>}
        {imports.data && imports.data.items.length === 0 && <EmptyState>{t(status || kind || userId ? 'imports.emptyFiltered' : 'imports.empty')}</EmptyState>}
        {imports.data && imports.data.items.length > 0 && (
          <>
            <DataTable<ImportSummary>
              rows={imports.data.items}
              rowKey="id"
              loading={imports.isPlaceholderData}
              minWidth={1150}
              columns={[
                {
                  key: 'fileName',
                  title: t('imports.fileName'),
                  width: 260,
                  fixed: 'left',
                  ellipsis: true,
                  render: (_value, item) => (
                    <span title={item.fileName}>
                      <Link to={`/imports/${item.id}`} className="font-medium text-primary hover:underline">
                        {item.fileName}
                      </Link>
                    </span>
                  ),
                },
                { key: 'scope', title: t('imports.scopeColumn'), width: 150, ellipsis: true, render: (_value, item) => tDynamic(`imports.scope.${importKind(item)}`, item.kind) },
                { key: 'snapshotDate', title: t('imports.snapshotDate'), width: 130, render: (_value, item) => item.snapshotDate.split('-').reverse().join('/') },
                {
                  key: 'status',
                  title: t('imports.sheetStatus'),
                  // Wide enough for "Đã kiểm tra, chưa ghi" in full (06/12/2026)
                  width: 200,
                  ...statusCell<ImportSummary>((item) => badgeStatus(STATUS_TONES[item.status], tDynamic(`imports.status.${item.status}`, item.status))),
                },
                {
                  key: 'result',
                  title: t('imports.result'),
                  width: 240,
                  ellipsis: true,
                  className: 'text-ink-meta',
                  render: (_value, item) => {
                    const ready = item.sheets.filter((sheet) => sheet.status === 'READY')
                    const sum = (field: 'inserted' | 'updated' | 'rejected') => ready.reduce((total, sheet) => total + sheet[field], 0)
                    return t('imports.resultLine', { inserted: sum('inserted'), updated: sum('updated'), rejected: sum('rejected') })
                  },
                },
                { key: 'uploader', title: t('imports.uploader'), width: 180, ellipsis: true, render: (_value, item) => <span title={item.userName ?? undefined}>{item.userName ?? '-'}</span> },
                { key: 'at', title: t('imports.at'), width: 152, className: 'whitespace-nowrap text-ink-meta', render: (_value, item) => formatDateTime(item.createdAt) },
              ]}
            />
            <Pagination page={imports.data.page} pageSize={imports.data.pageSize} total={imports.data.total} onPage={url.setPage} onPageSize={url.setPageSize} />
          </>
        )}
      </Card>
    </>
  )
}
