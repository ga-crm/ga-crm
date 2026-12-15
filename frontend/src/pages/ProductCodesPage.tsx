import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { DataTable } from '../components/DataTable'
import { Alert, Button, Card, Dialog, DialogForm, EmptyState, Field, FilterBand, FilterField, Input, PageHeader, Select, Spinner, TruncatedText } from '../components/ui'
import { formatDate, formatDateTime, t, tDynamic } from '../i18n'
import { api, errorMessage } from '../lib/api'
import { keys, queries } from '../lib/queries'
import { toast } from '../lib/toast'
import type { ProductCodeRequest, ProductCodeStatus } from '../lib/types'
import { useUrlState } from '../lib/useUrlState'
import { badgeStatus, statusCell } from '../lib/statusCell'
import { StatusText } from '../components/StatusCell'

const STATUSES: ProductCodeStatus[] = ['PENDING', 'ADDED', 'MERGED', 'SKIPPED']
const ROLES = ['Chính', 'Bổ trợ'] as const

type Deciding = { request: ProductCodeRequest; action: 'ADD' | 'MERGE' }

/** ADD: the name and role the catalogue takes, prefilled from the file. MERGE: the code it stands for. */
function DecideDialog({ deciding, onClose }: { deciding: Deciding; onClose: () => void }) {
  const { request, action } = deciding
  const queryClient = useQueryClient()
  const [name, setName] = useState(request.productName ?? '')
  const [role, setRole] = useState<string>(request.productRole === 'Chính' ? 'Chính' : 'Bổ trợ')
  const [target, setTarget] = useState(request.baseCode ?? '')
  const decide = useMutation({
    mutationFn: () =>
      api.post(`/product-code-requests/${request.id}/decision`, action === 'ADD' ? { action, productName: name.trim() || undefined, productRole: role } : { action, mergeInto: target.trim() }),
    onSuccess: async () => {
      await Promise.all([queryClient.invalidateQueries({ queryKey: keys.productCodes }), queryClient.invalidateQueries({ queryKey: keys.products })])
      toast.success(t(action === 'ADD' ? 'productCodes.added' : 'productCodes.merged', { code: request.productCode, target: target.trim() }))
      onClose()
    },
  })
  return (
    <DialogForm
      onSubmit={(event) => {
        event.preventDefault()
        decide.mutate()
      }}
      onCancel={onClose}
      submitLabel={t(action === 'ADD' ? 'productCodes.add' : 'productCodes.merge')}
      pending={decide.isPending}
      submitDisabled={action === 'MERGE' ? !target.trim() : !name.trim()}
      error={decide.isError ? errorMessage(decide.error) : undefined}
    >
      <p className="mb-3 text-caption text-ink-meta">{t(action === 'ADD' ? 'productCodes.addHint' : 'productCodes.mergeHint', { code: request.productCode })}</p>
      {action === 'ADD' ? (
        <>
          <Field label={t('productCodes.name')} htmlFor="code-name" required>
            <Input id="code-name" value={name} maxLength={200} onChange={(event) => setName(event.target.value)} />
          </Field>
          <Field label={t('productCodes.role')} htmlFor="code-role">
            <Select id="code-role" value={role} onChange={(event) => setRole(event.target.value)}>
              {ROLES.map((value) => (
                <option key={value} value={value}>
                  {value}
                </option>
              ))}
            </Select>
          </Field>
        </>
      ) : (
        <Field label={t('productCodes.mergeInto')} htmlFor="code-target" required>
          <Input id="code-target" value={target} maxLength={30} placeholder={t('productCodes.mergePlaceholder')} onChange={(event) => setTarget(event.target.value)} />
        </Field>
      )}
    </DialogForm>
  )
}

const tone = (status: ProductCodeStatus) => (status === 'PENDING' ? 'warning' : status === 'SKIPPED' ? 'muted' : 'success')

/**
 * Decided 09/12/2026: "Mã sản phẩm chờ duyệt". Codes a client file used that the shared catalogue
 * lacks, or names another way. The file was never held up by them; the GA director or Admin adds
 * the code as a draft, merges it into a code the catalogue has, or leaves the catalogue as it is.
 */
export function ProductCodesPage() {
  const url = useUrlState()
  const status = (url.oneOf('status', STATUSES) || 'PENDING') as ProductCodeStatus
  const requests = useQuery(queries.productCodes(status))
  const queryClient = useQueryClient()
  const [deciding, setDeciding] = useState<Deciding | null>(null)
  const skip = useMutation({
    mutationFn: (request: ProductCodeRequest) => api.post(`/product-code-requests/${request.id}/decision`, { action: 'SKIP' }),
    onSuccess: async (_, request) => {
      await queryClient.invalidateQueries({ queryKey: keys.productCodes })
      toast.info(t('productCodes.skipped', { code: request.productCode }))
    },
    onError: (error) => toast.error(t('productCodes.failed'), errorMessage(error)),
  })

  const items = requests.data?.items ?? []
  return (
    <>
      <PageHeader title={t('productCodes.title')} subtitle={t('productCodes.subtitle')} />
      <FilterBand className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <FilterField label={t('productCodes.status')} className="sm:w-56 sm:flex-none">
          <Select value={status} onChange={(event) => url.set({ status: event.target.value === 'PENDING' ? null : event.target.value })}>
            {STATUSES.map((value) => (
              <option key={value} value={value}>
                {tDynamic(`productCodes.status.${value}`, value)}
              </option>
            ))}
          </Select>
        </FilterField>
      </FilterBand>
      <Card>
        {requests.isPending && <Spinner />}
        {requests.isError && <Alert>{errorMessage(requests.error)}</Alert>}
        {requests.data && items.length === 0 && <EmptyState>{t(status === 'PENDING' ? 'productCodes.empty' : 'productCodes.emptyDecided')}</EmptyState>}
        {items.length > 0 && (
          <DataTable<ProductCodeRequest>
            rows={items}
            rowKey="id"
            minWidth={1500}
            columns={[
              {
                key: 'code',
                title: t('productCodes.code'),
                width: 150,
                fixed: 'left',
                render: (_value, request) => (
                  <>
                    <span className="block font-medium text-ink">{request.productCode}</span>
                    <span className="block text-caption text-ink-meta">{t(request.requestType === 'NEW' ? 'productCodes.typeNew' : 'productCodes.typeDifferent')}</span>
                  </>
                ),
              },
              {
                key: 'file',
                title: t('productCodes.inFile'),
                width: 260,
                render: (_value, request) => (
                  <>
                    <TruncatedText text={request.productName ?? '-'} />
                    <span className="block text-caption text-ink-meta">{[request.productType, request.productRole].filter(Boolean).join(' · ') || '-'}</span>
                  </>
                ),
              },
              {
                key: 'catalogue',
                title: t('productCodes.inCatalogue'),
                width: 260,
                render: (_value, request) =>
                  request.requestType === 'DIFFERENT' ? (
                    <>
                      <Link to={`/products/${encodeURIComponent(request.productCode)}`} className="block truncate text-primary hover:underline" title={request.catalogueName ?? undefined}>
                        {request.catalogueName ?? '-'}
                      </Link>
                      <span className="block text-caption text-ink-meta">{[request.catalogueType, request.catalogueRole].filter(Boolean).join(' · ') || '-'}</span>
                    </>
                  ) : request.baseCode ? (
                    <>
                      <span className="block truncate" title={request.baseName ?? undefined}>
                        {t('productCodes.base', { code: request.baseCode })}
                      </span>
                      <span className="block truncate text-caption text-ink-meta">{request.baseName ?? t('productCodes.baseUnknown')}</span>
                    </>
                  ) : (
                    <span className="text-ink-meta">{t('productCodes.notInCatalogue')}</span>
                  ),
              },
              { key: 'policies', title: t('productCodes.policies'), width: 96, align: 'right', className: 'tabular-nums', render: (_value, request) => request.policyCount },
              {
                key: 'seen',
                title: t('productCodes.firstSeen'),
                width: 200,
                render: (_value, request) => (
                  <>
                    <TruncatedText text={request.firstFileName ?? '-'} />
                    <span className="block text-caption text-ink-meta tabular-nums">{formatDate(request.firstSeenAt)}</span>
                  </>
                ),
              },
              {
                key: 'status',
                title: t('productCodes.status'),
                width: 160,
                // Decided 16/12/2026 (owner, table layout B): the status fills its cell; who decided stays under it
                onCell: statusCell<ProductCodeRequest>((request) => badgeStatus(tone(request.status), '')).onCell,
                render: (_value, request) => (
                  <>
                    <StatusText status={badgeStatus(tone(request.status), tDynamic(`productCodes.status.${request.status}`, request.status))} />
                    {request.status !== 'PENDING' && (
                      <span className="mt-1 block truncate text-caption text-ink-meta">
                        {[request.mergedInto && t('productCodes.mergedInto', { code: request.mergedInto }), request.decidedByName, formatDateTime(request.decidedAt)].filter(Boolean).join(' · ')}
                      </span>
                    )}
                  </>
                ),
              },
              {
                key: 'actions',
                // Three buttons side by side: Bỏ qua, Gộp vào mã có sẵn, Thêm vào danh mục
                width: 460,
                fixed: 'right',
                render: (_value, request) =>
                  request.status === 'PENDING' && (
                    <span className="flex justify-end gap-2">
                      <Button variant="ghost" disabled={skip.isPending} onClick={() => skip.mutate(request)}>
                        {t(request.requestType === 'NEW' ? 'productCodes.skip' : 'productCodes.keep')}
                      </Button>
                      {request.requestType === 'NEW' && (
                        <>
                          <Button variant="secondary" onClick={() => setDeciding({ request, action: 'MERGE' })}>
                            {t('productCodes.merge')}
                          </Button>
                          <Button onClick={() => setDeciding({ request, action: 'ADD' })}>{t('productCodes.add')}</Button>
                        </>
                      )}
                    </span>
                  ),
              },
            ]}
          />
        )}
      </Card>
      <Dialog title={deciding ? t(deciding.action === 'ADD' ? 'productCodes.addTitle' : 'productCodes.mergeTitle', { code: deciding.request.productCode }) : ''} open={!!deciding} onClose={() => setDeciding(null)}>
        {deciding && <DecideDialog deciding={deciding} onClose={() => setDeciding(null)} />}
      </Dialog>
    </>
  )
}
