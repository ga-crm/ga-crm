import { useQuery } from '@tanstack/react-query'
import { Settings2 } from 'lucide-react'
import { Link } from 'react-router-dom'
import { useMe } from '../auth/useMe'
import { DataTable } from '../components/DataTable'
import { Alert, Badge, Card, ClearFilters, EmptyState, FilterBand, FilterField, NotSet, PageHeader, Pagination, SearchInput, Select, Spinner, LinkButton } from '../components/ui'
import { t } from '../i18n'
import { errorMessage } from '../lib/api'
import { canEditProducts } from '../lib/nav'
import { entryAgeLabel, filterProducts } from '../lib/products'
import { queries } from '../lib/queries'
import { PRODUCT_ROLES } from '../lib/types'
import type { ProductView } from '../lib/types'
import { useListSearch } from '../lib/useListSearch'
import { useLeaveEmptyPage, useUrlState } from '../lib/useUrlState'

/**
 * TENANT-5: the shared product catalogue as a GA reads it, shown products only, by name. Decided
 * 30/11/2026: a table of the catalogue's facts, filtered by role and benefit group.
 */
export function ProductsPage() {
  const { data: me } = useMe()
  const url = useUrlState()
  const search = useListSearch(url)
  const products = useQuery(queries.products())
  const all = products.data?.items ?? []
  const role = url.oneOf('role', PRODUCT_ROLES)
  const categories = [...new Set(all.flatMap((product) => (product.category ? [product.category] : [])))].sort((a, b) => a.localeCompare(b, 'vi'))
  const category = url.get('category')
  // The list is small enough to filter here, so it follows every keystroke
  const found = filterProducts(all, search.input).filter((product) => (!role || product.productRole === role) && (!category || product.category === category))
  const rows = found.slice((url.page - 1) * url.pageSize, url.page * url.pageSize)
  useLeaveEmptyPage(url, products.data ? rows.length : undefined)
  const filtered = !!search.input || !!role || !!category

  return (
    <>
      <PageHeader
        title={t('products.title')}
        subtitle={t('products.subtitle')}
        action={
          // Decided 30/11/2026: the director keeps the shared catalogue, as the Platform Admin does
          me && canEditProducts(me) && (
            <LinkButton to="/products/manage" variant="secondary">
              <Settings2 size={16} aria-hidden />
              {t('products.manage')}
            </LinkButton>
          )
        }
      />
      <FilterBand className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <FilterField label={t('common.search')} className="sm:w-80 sm:flex-none">
          <SearchInput label={t('common.search')} placeholder={t('products.searchPlaceholder')} value={search.input} onValueChange={search.onChange} />
        </FilterField>
        <FilterField label={t('products.role')} className="sm:w-44 sm:flex-none">
          <Select value={role} onChange={(event) => url.set({ role: event.target.value || null, page: null })}>
            <option value="">{t('products.allRoles')}</option>
            {PRODUCT_ROLES.map((value) => (
              <option key={value} value={value}>
                {value}
              </option>
            ))}
          </Select>
        </FilterField>
        <FilterField label={t('products.category')} className="sm:w-56 sm:flex-none">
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
            url.set({ role: null, category: null, page: null })
          }}
        />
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
              minWidth={1260}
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
                {
                  key: 'role',
                  title: t('products.role'),
                  width: 120,
                  // PRD-6: a main product carries the policy, a rider is added to it
                  render: (_value, product) => (
                    <Badge tone={product.productRole === 'Chính' ? 'info' : 'muted'} icon={null}>
                      {product.productRole}
                    </Badge>
                  ),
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
              ]}
            />
            <Pagination page={url.page} pageSize={url.pageSize} total={found.length} onPage={url.setPage} onPageSize={url.setPageSize} />
          </>
        )}
      </Card>
    </>
  )
}
