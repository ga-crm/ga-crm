import { useQuery } from '@tanstack/react-query'
import { useEffect } from 'react'
import { Eye, FileUp, Pencil, Plus } from 'lucide-react'
import { Link } from 'react-router-dom'
import { useMe } from '../auth/useMe'
import { DataTable } from '../components/DataTable'
import { ProductForm } from '../components/ProductForms'
import { ProductLines } from '../components/ProductLines'
import { Alert, Button, Card, ClearFilters, Container, Dialog, EmptyState, FilterBand, FilterField, IconButton, IconLink, LinkButton, NotSet, PageHeader, Pagination, SearchInput, Segmented, Select, Spinner } from '../components/ui'
import { t } from '../i18n'
import { errorMessage } from '../lib/api'
import { canEditProducts, canUseClients } from '../lib/nav'
import { entryAgeLabel, filterProducts } from '../lib/products'
import { queries } from '../lib/queries'
import { PRODUCT_ROLES } from '../lib/types'
import type { ProductView } from '../lib/types'
import { useListSearch } from '../lib/useListSearch'
import { useLeaveEmptyPage, useUrlState } from '../lib/useUrlState'
import { statusCell } from '../lib/statusCell'

/**
 * TENANT-5: the shared product catalogue as a GA reads it, shown products only, by name. Decided
 * 30/11/2026: a table of the catalogue's facts, filtered by role and benefit group.
 */
function ProductCatalogue() {
  const { data: me } = useMe()
  const url = useUrlState()
  const search = useListSearch(url)
  const products = useQuery(queries.products())
  const all = products.data?.items ?? []
  const role = url.oneOf('role', PRODUCT_ROLES)
  const categories = [...new Set(all.flatMap((product) => (product.category ? [product.category] : [])))].sort((a, b) => a.localeCompare(b, 'vi'))
  const category = url.get('category')
  const types = [...new Set(all.flatMap((product) => (product.productType ? [product.productType] : [])))].sort((a, b) => a.localeCompare(b, 'vi'))
  const type = url.get('type')
  // Decided 09/12/2026: who uses each product, for whoever has a client book (CUS-5)
  const counts = !!me && canUseClients(me)
  const usage = useQuery({ ...queries.productUsage(), enabled: counts })
  const clientsOf = new Map(usage.data?.items.map((item) => [item.productCode, item.clients]))
  const chosen = url.oneOf('order', ['asc', 'desc']) as 'asc' | 'desc' | ''
  const order = counts && chosen ? chosen : null
  // The list is small enough to filter here, so it follows every keystroke
  const found = filterProducts(all, search.input).filter((product) => (!role || product.productRole === role) && (!category || product.category === category) && (!type || product.productType === type))
  if (order) found.sort((a, b) => ((clientsOf.get(a.productCode) ?? 0) - (clientsOf.get(b.productCode) ?? 0)) * (order === 'asc' ? 1 : -1))
  const rows = found.slice((url.page - 1) * url.pageSize, url.page * url.pageSize)
  useLeaveEmptyPage(url, products.data ? rows.length : undefined)
  const filtered = !!search.input || !!role || !!category || !!type
  // Decided 30/11/2026: the director keeps the shared catalogue, as the Platform Admin does (TENANT-5)
  const edits = !!me && canEditProducts(me)

  return (
    <>
      <FilterBand className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
        <FilterField label={t('common.search')} className="sm:max-w-sm sm:min-w-52 sm:flex-1">
          <SearchInput label={t('common.search')} placeholder={t('products.searchPlaceholder')} value={search.input} onValueChange={search.onChange} />
        </FilterField>
        <FilterField label={t('products.type')} className="sm:w-52 sm:flex-none">
          <Select value={type} onChange={(event) => url.set({ type: event.target.value || null, page: null })}>
            <option value="">{t('productLines.allTypes')}</option>
            {types.map((value) => (
              <option key={value} value={value}>
                {value}
              </option>
            ))}
          </Select>
        </FilterField>
        <FilterField label={t('products.role')} className="sm:w-40 sm:flex-none">
          <Select value={role} onChange={(event) => url.set({ role: event.target.value || null, page: null })}>
            <option value="">{t('products.allRoles')}</option>
            {PRODUCT_ROLES.map((value) => (
              <option key={value} value={value}>
                {value}
              </option>
            ))}
          </Select>
        </FilterField>
        <FilterField label={t('products.category')} className="sm:w-52 sm:flex-none">
          <Select value={category} onChange={(event) => url.set({ category: event.target.value || null, page: null })}>
            <option value="">{t('products.allCategories')}</option>
            {categories.map((value) => (
              <option key={value} value={value}>
                {value}
              </option>
            ))}
          </Select>
        </FilterField>
        <ClearFilters
          active={filtered}
          onClear={() => {
            search.onChange('')
            url.set({ role: null, category: null, type: null, page: null })
          }}
        />
        {/* Adding products sits at the end of the search bar; the rest of the catalogue has its own screen */}
        {edits && (
          <span className="flex flex-col gap-2 sm:ml-auto sm:flex-row">
            <LinkButton to="/products/import?tab=types" variant="secondary" className="w-full sm:w-auto">
              <FileUp size={16} aria-hidden />
              {t('imports.typesTitle')}
            </LinkButton>
            <Button className="w-full sm:w-auto" onClick={() => url.set({ create: 1 }, { push: true })}>
              <Plus size={16} aria-hidden />
              {t('platformProducts.add')}
            </Button>
          </span>
        )}
      </FilterBand>
      <Card>
        {products.isPending && <Spinner />}
        {products.isError && <Alert className="m-4">{errorMessage(products.error)}</Alert>}
        {products.data && found.length === 0 && <EmptyState>{all.length === 0 ? t('products.empty') : t('products.noMatchList')}</EmptyState>}
        {products.data && found.length > 0 && (
          <>
            <DataTable<ProductView>
              rows={rows}
              rowKey="productCode"
              minWidth={(counts ? 1610 : 1450) + 112}
              sort={counts ? { key: 'clients', order, onChange: (next) => url.set({ order: next, page: null }) } : undefined}
              columns={[
                {
                  key: 'name',
                  title: t('products.name'),
                  width: 320,
                  fixed: 'left',
                  render: (_value, product) => (
                    <Link to={`/products/${encodeURIComponent(product.productCode)}`} className="font-medium text-primary hover:underline">
                      {product.productName}
                    </Link>
                  ),
                },
                { key: 'code', title: t('products.code'), width: 200, ellipsis: true, className: 'tabular-nums text-ink-meta', render: (_value, product) => <span title={product.productCode}>{product.productCode}</span> },
                { key: 'type', title: t('products.type'), width: 190, ellipsis: true, render: (_value, product) => (product.productType ? <span title={product.productType}>{product.productType}</span> : <NotSet />) },
                ...(counts ? [{ key: 'clients', title: t('products.clients'), width: 160, align: 'right' as const, className: 'tabular-nums', render: (_value: unknown, product: ProductView) => (usage.data ? (clientsOf.get(product.productCode) ?? 0) : <NotSet />) }] : []),
                {
                  key: 'role',
                  title: t('products.role'),
                  width: 120,
                  // PRD-6: a main product carries the policy, a rider is added to it
                  // Decided 16/12/2026 (owner, table layout B): a main product fills its cell in blue, a rider stays white
                  ...statusCell<ProductView>((product) => ({ tone: product.productRole === 'Chính' ? 'blue' : 'gray', label: product.productRole, icon: null })),
                },
                { key: 'category', title: t('products.category'), width: 180, ellipsis: true, render: (_value, product) => (product.category ? <span title={product.category}>{product.category}</span> : <NotSet>{t('products.noCategory')}</NotSet>) },
                { key: 'entryAge', title: t('products.entryAge'), width: 150, className: 'whitespace-nowrap', render: (_value, product) => entryAgeLabel(product) ?? <NotSet /> },
                {
                  key: 'coverAge',
                  title: t('products.coverAge'),
                  width: 150,
                  className: 'whitespace-nowrap',
                  render: (_value, product) => (product.maxCoverAge === null ? <NotSet /> : t('products.years', { age: product.maxCoverAge })),
                },
                { key: 'gender', title: t('products.gender'), width: 110, render: (_value, product) => product.gender ?? <NotSet /> },
                { key: 'waiting', title: t('products.waitingPeriod'), width: 130, ellipsis: true, render: (_value, product) => (product.waitingPeriod ? <span title={product.waitingPeriod}>{product.waitingPeriod}</span> : <NotSet />) },
                // Decided 10/12/2026 (owner): open or edit a product from its row; editing is the director's (TENANT-5)
                {
                  key: 'actions',
                  title: t('common.actions'),
                  width: 112,
                  align: 'center',
                  fixed: 'right',
                  render: (_value, product) => (
                    <span className="inline-flex items-center gap-1">
                      <IconLink to={`/products/${encodeURIComponent(product.productCode)}`} label={t('products.open')}>
                        <Eye className="size-4" aria-hidden />
                      </IconLink>
                      {edits && (
                        <IconButton label={t('products.edit')} onClick={() => url.set({ edit: product.productCode }, { push: true })}>
                          <Pencil className="size-4" aria-hidden />
                        </IconButton>
                      )}
                    </span>
                  ),
                },
              ]}
            />
            <Pagination page={url.page} pageSize={url.pageSize} total={found.length} onPage={url.setPage} onPageSize={url.setPageSize} />
          </>
        )}
      </Card>

    </>
  )
}

/**
 * Decided 07/12/2026 (owner): the products page shows first the products customers hold, for whoever has
 * a client book; the shared catalogue is its other view. Marketing sees the catalogue only (CUS-5).
 */
export function ProductsPage() {
  const { data: me } = useMe()
  const url = useUrlState()
  const held = !!me && canUseClients(me) && url.get('view') !== 'catalogue'
  const creating = !!me && canEditProducts(me) && url.get('create') === '1'
  // The catalogue row's edit action: the form needs the product's full record, as the platform list has it
  const editCode = (!!me && canEditProducts(me) && url.get('edit')) || ''
  const platform = useQuery({ ...queries.platformProducts(), enabled: !!editCode })
  const edited = platform.data?.items.find((product) => product.productCode === editCode)
  // A code that is not in the catalogue closes the dialog instead of leaving it stuck
  const staleEdit = !!editCode && !!platform.data && !edited
  useEffect(() => {
    if (staleEdit) url.set({ edit: null })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [staleEdit])

  return (
    <>
      <PageHeader title={t('products.title')} subtitle={t('products.subtitle')} />
      {me && canUseClients(me) && (
        <Container className="flex-none pb-3">
          <Segmented
            label={t('productLines.view')}
            value={held ? 'held' : 'catalogue'}
            options={[
              { value: 'held', label: t('productLines.viewHeld') },
              { value: 'catalogue', label: t('productLines.viewCatalogue') },
            ]}
            onValueChange={(next) => url.set({ view: next === 'catalogue' ? 'catalogue' : null, page: null, q: null, type: null, state: null, agent: null, role: null, category: null, order: null })}
          />
        </Container>
      )}
      {held ? <ProductLines /> : <ProductCatalogue />}

      <Dialog size="xl" title={t('platformProducts.add')} open={creating} onClose={() => url.set({ create: null })}>
        {creating && <ProductForm onClose={() => url.set({ create: null })} />}
      </Dialog>
      <Dialog size="xl" title={edited ? t('platformProducts.editTitle', { code: edited.productCode }) : ''} open={!!edited} onClose={() => url.set({ edit: null })}>
        {edited && <ProductForm key={edited.productCode} product={edited} onClose={() => url.set({ edit: null })} />}
      </Dialog>
    </>
  )
}
