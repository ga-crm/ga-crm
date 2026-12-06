import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { hasPermission } from '../auth/access'
import { useMe } from '../auth/useMe'
import { Alert, Badge, Card, EmptyState, PageHeader, Pagination, Spinner } from '../components/ui'
import { DataTable } from '../components/DataTable'
import type { BadgeTone } from '../components/ui'
import { formatDateTime, t, tDynamic } from '../i18n'
import { errorMessage } from '../lib/api'
import { queries } from '../lib/queries'
import type { ImportSummary } from '../lib/types'
import { usePrefetchNextPage } from '../lib/usePrefetchNextPage'
import { useLeaveEmptyPage, useUrlState } from '../lib/useUrlState'

const STATUS_TONES: Record<string, BadgeTone> = {
  PARSING: 'muted',
  VALIDATED: 'warning',
  COMMITTING: 'info',
  COMMITTED: 'success',
  FAILED: 'muted',
}

/** Decided 30/11/2026: what an import took in; a Success import made before scopes took several kinds. */
const importScopeKey = (item: Pick<ImportSummary, 'kind' | 'scope'>) => `imports.scope.${item.kind === 'LEADS' ? 'LEADS' : (item.scope ?? 'SUCCESS')}`

/** IMP-12. Each "Dữ liệu" screen starts its own imports (decided 30/11/2026), so this one only lists them. */
export function ImportsPage() {
  const { data: me } = useMe()
  const url = useUrlState()
  const params = { page: url.page, pageSize: url.pageSize }
  const imports = useQuery(queries.imports(params))
  usePrefetchNextPage(queries.imports, params, imports.data)
  useLeaveEmptyPage(url, imports.data?.items.length)

  const showAll = hasPermission(me, 'imports.view_all')

  return (
    <>
      <PageHeader title={t('imports.historyTitle')} subtitle={t(showAll ? 'imports.historyAll' : 'imports.historyOwn')} />
      <Card>
        {imports.isPending && <Spinner />}
        {imports.isError && <Alert className="m-4">{errorMessage(imports.error)}</Alert>}
        {imports.data && imports.data.items.length === 0 && <EmptyState>{t('imports.empty')}</EmptyState>}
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
                { key: 'scope', title: t('imports.scopeColumn'), width: 150, ellipsis: true, render: (_value, item) => tDynamic(importScopeKey(item), item.kind) },
                { key: 'snapshotDate', title: t('imports.snapshotDate'), width: 130, render: (_value, item) => item.snapshotDate.split('-').reverse().join('/') },
                {
                  key: 'status',
                  title: t('imports.sheetStatus'),
                  // Wide enough for "Đã kiểm tra, chưa ghi" in full (06/12/2026)
                  width: 200,
                  render: (_value, item) => <Badge tone={STATUS_TONES[item.status]}>{tDynamic(`imports.status.${item.status}`, item.status)}</Badge>,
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
