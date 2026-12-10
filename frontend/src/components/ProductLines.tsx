import { useQuery } from '@tanstack/react-query'
import { Eye, FileSpreadsheet, Pencil } from 'lucide-react'
import { Link } from 'react-router-dom'
import { runsGa } from '../auth/access'
import { useMe } from '../auth/useMe'
import { useIsMobile } from '../hooks/use-mobile'
import { formatVnd, t } from '../i18n'
import { pickerLabel, pickerRows } from '../lib/agentTree'
import { errorMessage } from '../lib/api'
import { columnsWidth, fitTitles } from '../lib/columnTitles'
import { canImportProductLines } from '../lib/nav'
import { queries } from '../lib/queries'
import type { ProductLinePolicy } from '../lib/types'
import { useListSearch } from '../lib/useListSearch'
import { usePrefetchNextPage } from '../lib/usePrefetchNextPage'
import { useLeaveEmptyPage, useUrlState } from '../lib/useUrlState'
import { DataTable } from './DataTable'
import type { DataColumns } from './DataTable'
import { ProductName, ProductStatus, SumAssured } from './ProductCells'
import { Alert, Card, ClearFilters, EmptyState, FilterBand, FilterField, IconLink, LinkButton, NotSet, Pagination, PhoneLine, SearchInput, Select, Spinner, TruncatedText } from './ui'

/** One product of the list, with its policy and where it stands in the policy's run of rows. */
interface LineRow {
  key: string
  policy: ProductLinePolicy
  line: ProductLinePolicy['lines'][number]
  /** Rows the policy's merged cells span on its first product; 0 on the others. */
  span: number
}

const STATES = ['active', 'ended'] as const
const text = (value: string | null) => (value ? <TruncatedText text={value} /> : <NotSet />)

/**
 * Decided 07/12/2026 (owner): the products customers hold, in the columns of the insurer's product file,
 * matched with the client list by policy number. A product per line, the policy's cells merged across
 * its products; pages hold whole policies. The API keeps to the policies the viewer sees (CUS-8) and
 * masks the phone unless they look after the customer (PDP-3).
 */
export function ProductLines() {
  const { data: me } = useMe()
  const url = useUrlState()
  const search = useListSearch(url)
  const type = url.get('type')
  const state = url.oneOf('state', STATES)
  const canPickAgent = runsGa(me)
  const tree = useQuery({ ...queries.agentTree(), enabled: canPickAgent })
  const agent = canPickAgent ? url.get('agent') : ''
  const params = { page: url.page, pageSize: url.pageSize, q: search.committed, type: type || undefined, state: state || undefined, agent: agent || undefined }
  const page = useQuery(queries.productLines(params))
  usePrefetchNextPage(queries.productLines, params, page.data)
  useLeaveEmptyPage(url, page.data?.items.length)
  const wide = !useIsMobile()
  const filtered = !!(search.input || type || state || agent)
  const rows: LineRow[] = (page.data?.items ?? []).flatMap((policy) => policy.lines.map((line, at) => ({ key: `${policy.policyNo}:${at}`, policy, line, span: at === 0 ? policy.lines.length : 0 })))
  // The policy's cells are written once, over all its products
  const shared = { onCell: (row: LineRow) => ({ rowSpan: row.span }) }
  const left = wide ? ('left' as const) : undefined

  const columns: DataColumns<LineRow> = fitTitles([
    {
      key: 'policyNo',
      title: t('contracts.col.policyNo'),
      width: 116,
      align: 'center',
      fixed: left,
      className: 'tabular-nums',
      ...shared,
      render: (_value, { policy }) =>
        policy.holderClientId ? (
          <Link to={`/clients/${policy.holderClientId}?tab=policies&no=${encodeURIComponent(policy.policyNo)}`} title={t('clients.openPolicy', { no: policy.policyNo })} className="text-primary hover:underline">
            {policy.policyNo}
          </Link>
        ) : (
          policy.policyNo
        ),
    },
    {
      key: 'holder',
      title: t('contracts.col.holder'),
      width: 210,
      fixed: left,
      ...shared,
      render: (_value, { policy }) =>
        policy.holderClientId ? (
          <TruncatedText text={policy.holderName ?? ''}>
            <Link to={`/clients/${policy.holderClientId}`} className="font-medium text-primary hover:underline">
              {policy.holderName}
            </Link>
          </TruncatedText>
        ) : (
          text(policy.holderName)
        ),
    },
    { key: 'code', title: t('contracts.col.code'), width: 128, align: 'center', className: 'tabular-nums', ...shared, render: (_value, { policy }) => policy.holderCode ?? <NotSet /> },
    { key: 'mainInsured', title: t('contracts.col.insured'), width: 190, ...shared, render: (_value, { policy }) => text(policy.insuredName) },
    { key: 'phone', title: t('contracts.col.phone'), width: 160, ...shared, render: (_value, { policy }) => (policy.phone ? <PhoneLine phone={policy.phone} name={policy.holderName ?? ''} label={false} /> : <NotSet />) },
    { key: 'lineNo', title: t('productLines.col.lineNo'), width: 76, align: 'right', className: 'tabular-nums text-ink-meta', render: (_value, { line }) => line.lineNo ?? '-' },
    { key: 'type', title: t('productLines.col.type'), width: 190, render: (_value, { line }) => text(line.productType) },
    { key: 'name', title: t('productLines.col.name'), width: 340, render: (_value, { line }) => <ProductName name={line.productName} code={line.productCode} inCatalogue={line.inCatalogue} /> },
    { key: 'insured', title: t('productLines.col.insured'), width: 200, render: (_value, { line }) => text(line.insuredName) },
    { key: 'sumAssured', title: t('productLines.col.sumAssured'), width: 150, align: 'right', className: 'tabular-nums whitespace-nowrap', render: (_value, { line }) => <SumAssured value={line.sumAssuredVnd} note={line.sumAssuredNote} /> },
    { key: 'premium', title: t('productLines.col.premium'), width: 150, align: 'right', className: 'tabular-nums whitespace-nowrap', render: (_value, { line }) => (line.premiumVnd === null ? <NotSet /> : formatVnd(line.premiumVnd)) },
    { key: 'status', title: t('productLines.col.status'), width: 230, render: (_value, { line }) => <ProductStatus status={line.status} active={line.active} /> },
    // Decided 10/12/2026 (owner): the policy on its holder's page, and its edit form for whoever may change the holder (CUS-6)
    {
      key: 'actions',
      title: t('common.actions'),
      width: 112,
      align: 'center',
      fixed: wide ? 'right' : undefined,
      ...shared,
      render: (_value, { policy }) =>
        policy.holderClientId && (
          <span className="inline-flex items-center gap-1">
            <IconLink to={`/clients/${policy.holderClientId}?tab=policies&no=${encodeURIComponent(policy.policyNo)}`} label={t('productLines.openPolicy')}>
              <Eye className="size-4" aria-hidden />
            </IconLink>
            {policy.canEdit && (
              <IconLink to={`/clients/${policy.holderClientId}?tab=policies&policy=${encodeURIComponent(policy.policyNo)}`} label={t('productLines.editPolicy')}>
                <Pencil className="size-4" aria-hidden />
              </IconLink>
            )}
          </span>
        ),
    },
  ])

  return (
    <>
      <FilterBand className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
        <FilterField label={t('common.search')} className="sm:w-72 sm:flex-none">
          <SearchInput label={t('common.search')} placeholder={t('productLines.searchPlaceholder')} value={search.input} onValueChange={search.onChange} />
        </FilterField>
        <FilterField label={t('productLines.col.type')} className="sm:w-56 sm:flex-none">
          <Select value={type} onChange={(event) => url.set({ type: event.target.value || null, page: null })}>
            <option value="">{t('productLines.allTypes')}</option>
            {(page.data?.types ?? []).map((item) => (
              <option key={item.type} value={item.type}>
                {t('productLines.typeOption', { type: item.type, count: item.count })}
              </option>
            ))}
          </Select>
        </FilterField>
        <FilterField label={t('productLines.state')} className="sm:w-48 sm:flex-none">
          <Select value={state} onChange={(event) => url.set({ state: event.target.value || null, page: null })}>
            <option value="">{t('productLines.allStates')}</option>
            {STATES.map((value) => (
              <option key={value} value={value}>
                {t(`productLines.${value}`)}
              </option>
            ))}
          </Select>
        </FilterField>
        {canPickAgent && (
          <FilterField label={t('contracts.agent')} className="sm:w-56 sm:flex-none">
            <Select value={agent} onChange={(event) => url.set({ agent: event.target.value || null, page: null })}>
              <option value="">{t('contracts.allAgents')}</option>
              {pickerRows(tree.data?.items ?? []).map((row) => (
                <option key={row.agent.agentCode} value={row.agent.agentCode}>
                  {pickerLabel(row)}
                </option>
              ))}
            </Select>
          </FilterField>
        )}
        <ClearFilters
          active={filtered}
          onClear={() => {
            search.onChange('')
            url.set({ q: null, type: null, state: null, agent: null, page: null })
          }}
        />
        <span className="flex flex-col gap-2 sm:ml-auto sm:flex-row sm:items-center sm:gap-3">
          {page.data && rows.length > 0 && <span className="text-caption text-ink-meta">{t('productLines.summary', { lines: page.data.lines, policies: page.data.total, active: page.data.activeLines })}</span>}
          {me && canImportProductLines(me) && (
            <LinkButton to="/products/import" variant="secondary" className="w-full sm:w-auto">
              <FileSpreadsheet aria-hidden size={16} />
              {t('productLines.import')}
            </LinkButton>
          )}
        </span>
      </FilterBand>
      <Card>
        {page.isPending && <Spinner />}
        {page.isError && <Alert className="m-4">{errorMessage(page.error)}</Alert>}
        {page.data && rows.length === 0 && <EmptyState>{filtered ? t('productLines.noMatch') : t('productLines.empty')}</EmptyState>}
        {page.data && rows.length > 0 && (
          <>
            <DataTable<LineRow> rows={rows} rowKey="key" loading={page.isPlaceholderData} minWidth={columnsWidth(columns)} columns={columns} />
            <Pagination page={page.data.page} pageSize={page.data.pageSize} total={page.data.total} onPage={url.setPage} onPageSize={url.setPageSize} />
          </>
        )}
      </Card>
    </>
  )
}
