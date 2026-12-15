import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { FileUp, Plus } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Alert, Button, Card, ClearFilters, ConfirmDialog, Dialog, EmptyState, FilterBand, FilterField, PageHeader, Pagination, RowMenu, SearchInput, Select, Spinner } from '../components/ui'
import { DataTable } from '../components/DataTable'
import { ProductFileForm } from '../components/ProductFileImport'
import { ProductForm } from '../components/ProductForms'
import { t } from '../i18n'
import { api, errorMessage } from '../lib/api'
import { filterProducts } from '../lib/products'
import { keys, queries } from '../lib/queries'
import { toast } from '../lib/toast'
import type { Product } from '../lib/types'
import { useListSearch } from '../lib/useListSearch'
import { useLeaveEmptyPage, useUrlState } from '../lib/useUrlState'
import { badgeStatus, statusCell } from '../lib/statusCell'

const STATUSES = ['shown', 'hidden'] as const

/** TENANT-5: Nền tảng > Sản phẩm bảo hiểm. The Platform Admin keeps the catalogue every GA shares. */
export function PlatformProductsPage() {
  const queryClient = useQueryClient()
  const url = useUrlState()
  const search = useListSearch(url)
  const status = url.oneOf('status', STATUSES)
  const creating = url.get('create') === '1'
  const uploading = url.get('upload') === '1'
  const editCode = url.get('edit')
  // A confirmation for hiding stays out of the URL
  const [hiding, setHiding] = useState<Product | null>(null)

  const products = useQuery(queries.platformProducts())
  const all = products.data?.items ?? []
  const found = filterProducts(all, search.input).filter((product) => !status || product.active === (status === 'shown'))
  const rows = found.slice((url.page - 1) * url.pageSize, url.page * url.pageSize)
  useLeaveEmptyPage(url, products.data ? rows.length : undefined)

  const editing = all.find((product) => product.productCode === editCode)
  // A code that is no longer in the catalogue closes the dialog instead of leaving it stuck
  const staleEdit = !!editCode && !!products.data && !editing
  useEffect(() => {
    if (staleEdit) url.set({ edit: null })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [staleEdit])

  const toggle = useMutation({
    mutationFn: (product: Product) => api.patch(`/platform/products/${encodeURIComponent(product.productCode)}`, { active: !product.active }),
    onSuccess: async (_, product) => {
      await queryClient.invalidateQueries({ queryKey: keys.products })
      if (product.active) toast.info(t('toast.productHidden', { name: product.productName }), t('toast.productHiddenDetail'))
      else toast.success(t('toast.productShown', { name: product.productName }))
      setHiding(null)
    },
    onError: (error, product) => {
      // Hiding reports in its confirmation; showing again has nowhere else to say it
      if (!product.active) toast.error(t('toast.productToggleFailed'), errorMessage(error))
    },
  })

  const filtered = !!(search.input || status)
  return (
    <>
      <PageHeader title={t('platformProducts.title')} subtitle={t('platformProducts.subtitle')} />
      <FilterBand className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
        <FilterField label={t('common.search')} className="sm:max-w-sm sm:min-w-56 sm:flex-1">
          <SearchInput label={t('common.search')} placeholder={t('products.searchPlaceholder')} value={search.input} onValueChange={search.onChange} />
        </FilterField>
        <FilterField label={t('platformProducts.status')} className="sm:w-48 sm:flex-none">
          <Select value={status} onChange={(event) => url.set({ status: event.target.value, page: null })}>
            <option value="">{t('platformProducts.allStatuses')}</option>
            <option value="shown">{t('platformProducts.shown')}</option>
            <option value="hidden">{t('platformProducts.hiddenStatus')}</option>
          </Select>
        </FilterField>
        <ClearFilters
          active={filtered}
          onClear={() => {
            search.onChange('')
            url.set({ status: null, page: null })
          }}
        />
        {/* The catalogue's actions sit in the search bar, at its end, as on the Products page */}
        <span className="flex flex-col gap-2 sm:ml-auto sm:flex-row">
          <Button variant="secondary" className="w-full sm:w-auto" onClick={() => url.set({ upload: 1 }, { push: true })}>
            <FileUp aria-hidden size={16} />
            {t('platformProducts.upload')}
          </Button>
          <Button className="w-full sm:w-auto" onClick={() => url.set({ create: 1 }, { push: true })}>
            <Plus aria-hidden size={16} />
            {t('platformProducts.addEntry')}
          </Button>
        </span>
      </FilterBand>
      <Card>
        {products.isPending && <Spinner />}
        {products.isError && <Alert className="m-4">{errorMessage(products.error)}</Alert>}
        {products.data && found.length === 0 && <EmptyState>{all.length === 0 ? t('platformProducts.empty') : t('platformProducts.noMatch')}</EmptyState>}
        {products.data && found.length > 0 && (
          <>
            <DataTable<Product>
              rows={rows}
              rowKey="productCode"
              minWidth={1132}
              columns={[
                { key: 'name', title: t('products.name'), width: 240, ellipsis: true, className: 'font-medium text-ink', render: (_value, product) => <span title={product.productName}>{product.productName}</span> },
                { key: 'code', title: t('products.code'), width: 210, ellipsis: true, className: 'tabular-nums', render: (_value, product) => <span title={product.productCode}>{product.productCode}</span> },
                { key: 'type', title: t('products.type'), width: 190, ellipsis: true, render: (_value, product) => <span title={product.productType ?? undefined}>{product.productType ?? '-'}</span> },
                { key: 'role', title: t('products.role'), width: 96, ...statusCell<Product>((product) => ({ tone: product.productRole === 'Chính' ? 'blue' : 'gray', label: product.productRole, icon: null })) },
                { key: 'category', title: t('products.category'), width: 150, ellipsis: true, render: (_value, product) => <span title={product.category ?? undefined}>{product.category ?? '-'}</span> },
                {
                  key: 'status',
                  title: t('platformProducts.status'),
                  width: 132,
                  ...statusCell<Product>((product) => (product.active ? badgeStatus('success', t('platformProducts.shown')) : badgeStatus('muted', t('platformProducts.hiddenStatus')))),
                },
                {
                  key: 'actions',
                  title: t('common.actions'),
                  width: 112,
                  fixed: 'right',
                  render: (_value, product) => (
                    <span className="flex items-center gap-1 whitespace-nowrap">
                      <Button variant="ghost" onClick={() => url.set({ edit: product.productCode }, { push: true })}>
                        {t('platformProducts.edit')}
                      </Button>
                      <RowMenu
                        label={t('common.more')}
                        items={[
                          product.active
                            ? { label: t('platformProducts.hide'), danger: true, onSelect: () => setHiding(product) }
                            : { label: t('platformProducts.show'), disabled: toggle.isPending, onSelect: () => toggle.mutate(product) },
                        ]}
                      />
                    </span>
                  ),
                },
              ]}
            />
            <Pagination page={url.page} pageSize={url.pageSize} total={found.length} onPage={url.setPage} onPageSize={url.setPageSize} />
          </>
        )}
      </Card>

      <Dialog size="xl" title={t('platformProducts.add')} open={creating} onClose={() => url.set({ create: null })}>
        {creating && <ProductForm onClose={() => url.set({ create: null })} />}
      </Dialog>
      <Dialog size="xl" title={editing ? t('platformProducts.editTitle', { code: editing.productCode }) : ''} open={!!editing} onClose={() => url.set({ edit: null })}>
        {editing && <ProductForm key={editing.productCode} product={editing} onClose={() => url.set({ edit: null })} />}
      </Dialog>
      <Dialog size="xl" title={t('platformProducts.upload')} open={uploading} onClose={() => url.set({ upload: null })}>
        {uploading && <ProductFileForm onClose={() => url.set({ upload: null })} />}
      </Dialog>
      <ConfirmDialog
        message={hiding ? t('platformProducts.confirmHide', { name: hiding.productName }) : null}
        danger
        pending={toggle.isPending}
        error={toggle.isError && hiding ? errorMessage(toggle.error) : undefined}
        onConfirm={() => hiding && toggle.mutate(hiding)}
        onClose={() => {
          setHiding(null)
          toggle.reset()
        }}
      />
    </>
  )
}
