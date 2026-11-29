import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowLeft } from 'lucide-react'
import { Link } from 'react-router-dom'
import { DataTable } from '../components/DataTable'
import { Alert, Button, Card, EmptyState, PageHeader, Pagination, Spinner } from '../components/ui'
import { formatDateTime, t } from '../i18n'
import { api, errorMessage } from '../lib/api'
import { keys, queries } from '../lib/queries'
import { toast } from '../lib/toast'
import type { DeletedLead } from '../lib/types'
import { usePrefetchNextPage } from '../lib/usePrefetchNextPage'
import { useUrlState } from '../lib/useUrlState'

/** LEAD-40: leads deleted in the last 30 days, restorable unless merged. */
export function DeletedLeadsPage() {
  const url = useUrlState()
  const queryClient = useQueryClient()
  const params = { page: url.page, pageSize: url.pageSize }
  const list = useQuery(queries.deletedLeads(params))
  usePrefetchNextPage(queries.deletedLeads, params, list.data)
  const restore = useMutation({
    mutationFn: (lead: DeletedLead) => api.post(`/leads/${lead.id}/restore`),
    onSuccess: async (_, lead) => {
      await queryClient.invalidateQueries({ queryKey: keys.leads })
      toast.success(t('toast.leadRestored', { name: lead.fullName }))
    },
    onError: (error) => toast.error(t('toast.leadRestoreFailed'), errorMessage(error)),
  })

  return (
    <>
      <PageHeader
        title={t('leads.deletedTitle')}
        subtitle={t('leads.deletedHelp')}
        action={
          <Link to="/leads" className="inline-flex items-center gap-1 text-caption text-primary hover:underline">
            <ArrowLeft aria-hidden size={14} />
            {t('leads.back')}
          </Link>
        }
      />
      <Card>
        {list.isPending && <Spinner />}
        {list.isError && <Alert className="m-4">{errorMessage(list.error)}</Alert>}
        {list.data && list.data.items.length === 0 && <EmptyState>{t('leads.deletedEmpty')}</EmptyState>}
        {list.data && list.data.items.length > 0 && (
          <DataTable<DeletedLead>
            rows={list.data.items}
            rowKey="id"
            minWidth={880}
            columns={[
              { key: 'name', title: t('leads.colName'), width: 240, fixed: 'left', ellipsis: true, render: (_value, item) => <span title={item.fullName}>{item.fullName}</span> },
              { key: 'phone', title: t('leads.colPhone'), width: 130, className: 'tabular-nums', render: (_value, item) => item.phone ?? '-' },
              { key: 'deletedAt', title: t('leads.deletedAt'), width: 150, render: (_value, item) => formatDateTime(item.deletedAt) },
              { key: 'deletedBy', title: t('leads.deletedBy'), width: 150, ellipsis: true, render: (_value, item) => item.deletedBy ?? '-' },
              { key: 'reason', title: t('leads.deleteReason'), width: 220, ellipsis: true, render: (_value, item) => <span title={item.reason ?? ''}>{item.reason ?? '-'}</span> },
              {
                key: 'actions',
                title: '',
                width: 130,
                fixed: 'right',
                render: (_value, item) =>
                  item.mergedInto ? (
                    <Link to={`/leads/${item.mergedInto}`} className="text-caption text-primary hover:underline">
                      {t('leads.mergedOpen')}
                    </Link>
                  ) : (
                    <Button variant="ghost" disabled={restore.isPending} title={t('leads.restoreUntil', { at: formatDateTime(item.restorableUntil) })} onClick={() => restore.mutate(item)}>
                      {t('leads.restore')}
                    </Button>
                  ),
              },
            ]}
          />
        )}
        {list.data && list.data.total > 0 && <Pagination page={list.data.page} pageSize={list.data.pageSize} total={list.data.total} onPage={url.setPage} onPageSize={url.setPageSize} />}
      </Card>
    </>
  )
}
