import { useMutation, useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { Download } from 'lucide-react'
import { Link } from 'react-router-dom'
import { hasPermission, hasRole } from '../auth/access'
import { useMe } from '../auth/useMe'
import { useIsMobile } from '../hooks/use-mobile'
import { formatDateTime, formatVnd, t } from '../i18n'
import { pickerLabel, pickerRows } from '../lib/agentTree'
import { api, errorMessage } from '../lib/api'
import { yesNo } from '../lib/clientLabels'
import { showDate } from '../lib/leadLabels'
import { queries } from '../lib/queries'
import { toast } from '../lib/toast'
import { CLIENT_TIERS } from '../lib/types'
import type { ContractGroup, ContractPolicy } from '../lib/types'
import { useListSearch } from '../lib/useListSearch'
import { usePrefetchNextPage } from '../lib/usePrefetchNextPage'
import { useLeaveEmptyPage, useUrlState } from '../lib/useUrlState'
import { DataTable } from './DataTable'
import { TierBadge } from './TierBadge'
import { Alert, Button, Card, ClearFilters, EmptyState, FilterBand, FilterField, NotSet, Pagination, PhoneLine, SearchInput, Select, Spinner, TruncatedText } from './ui'

/** A free text cell on one line; decided 04/12/2026: a cut text shows whole in a tooltip. */
function TextCell({ value }: { value: string | number | null | undefined }) {
  return value === null || value === undefined || value === '' ? <NotSet /> : <TruncatedText text={String(value)} />
}

const DATE = 'whitespace-nowrap text-ink-meta'

/** The policies of one owner, under their row: columns 1-12 of the client file. */
function OwnerPolicies({ policies }: { policies: readonly ContractPolicy[] }) {
  return (
    <DataTable<ContractPolicy>
      fill={false}
      rows={policies}
      rowKey="policyNo"
      minWidth={1572}
      columns={[
        { key: 'policyNo', title: t('contracts.col.policyNo'), width: 124, className: 'tabular-nums', render: (_value, row) => row.policyNo },
        { key: 'insured', title: t('contracts.col.insured'), width: 200, render: (_value, row) => <TextCell value={row.insuredName} /> },
        { key: 'status', title: t('contracts.col.status'), width: 140, render: (_value, row) => <TextCell value={row.status} /> },
        { key: 'effective', title: t('contracts.col.effective'), width: 124, className: DATE, render: (_value, row) => showDate(row.effectiveDate) ?? <NotSet /> },
        { key: 'maturity', title: t('contracts.col.maturity'), width: 124, className: DATE, render: (_value, row) => showDate(row.maturityDate) ?? <NotSet /> },
        { key: 'split', title: t('contracts.col.split'), width: 96, align: 'right', className: 'tabular-nums', render: (_value, row) => (row.splitPercent === null ? <NotSet /> : `${row.splitPercent}%`) },
        { key: 'frequency', title: t('contracts.col.frequency'), width: 140, render: (_value, row) => <TextCell value={row.premiumFrequency} /> },
        { key: 'planned', title: t('contracts.col.planned'), width: 160, align: 'right', className: 'tabular-nums whitespace-nowrap', render: (_value, row) => (row.plannedPremiumVnd === null ? <NotSet /> : formatVnd(row.plannedPremiumVnd)) },
        { key: 'base', title: t('contracts.col.base'), width: 190, align: 'right', className: 'tabular-nums whitespace-nowrap', render: (_value, row) => (row.basePremiumVnd === null ? <NotSet /> : formatVnd(row.basePremiumVnd)) },
        { key: 'beneficiary', title: t('contracts.col.beneficiary'), width: 150, render: (_value, row) => yesNo(row.hasBeneficiary) ?? <NotSet /> },
      ]}
    />
  )
}

/**
 * Decided 03/12/2026 (owner): the client list as the insurer's client file ("Danh sách hợp đồng còn
 * hiệu lực cá nhân"), in its columns and order. Decided 04/12/2026 (owner): one row per policy owner
 * (bên mua), by name, with their details once and how many policies they own; the row opens to show
 * those policies. Contact data shows only for the clients the viewer looks after (PDP-3).
 */
export function ContractList() {
  const { data: me } = useMe()
  const url = useUrlState()
  const search = useListSearch(url)
  const tier = url.oneOf('tier', CLIENT_TIERS)
  // Only who sees every policy filters by agent; an agent's list is their own
  const canPickAgent = hasRole(me, 'GAD') || hasRole(me, 'ADMIN')
  const tree = useQuery({ ...queries.agentTree(), enabled: canPickAgent })
  const agent = canPickAgent ? url.get('agent') : ''
  const params = { page: url.page, pageSize: url.pageSize, q: search.committed, tier, agent: agent || undefined }
  const contracts = useQuery(queries.contracts(params))
  usePrefetchNextPage(queries.contracts, params, contracts.data)
  useLeaveEmptyPage(url, contracts.data?.items.length)
  const items = contracts.data?.items ?? []
  const total = contracts.data?.total ?? 0
  const filtered = !!(search.input || tier || agent)
  const wide = !useIsMobile()
  const offset = (url.page - 1) * url.pageSize
  // Which owners are open; a reload closes them, as nothing else on the page depends on it
  const [open, setOpen] = useState<readonly string[]>([])

  const canExport = hasPermission(me, 'exports.data')
  const exportFile = useMutation({
    mutationFn: () => api.download('/clients/contracts/export.xlsx', { q: search.committed, tier, agent: agent || undefined }),
    onSuccess: () => toast.success(t('toast.contractsExported', { count: total }), t('toast.contractsExportedDetail')),
    onError: (error) => toast.error(t('toast.contractsExportFailed'), errorMessage(error)),
  })

  return (
    <>
      <FilterBand className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
        <FilterField label={t('common.search')} className="sm:w-72 sm:flex-none">
          <SearchInput label={t('common.search')} placeholder={t('contracts.searchPlaceholder')} value={search.input} onValueChange={search.onChange} />
        </FilterField>
        {canPickAgent && (
          <FilterField label={t('contracts.agent')} className="sm:w-64 sm:flex-none">
            <Select value={agent} onChange={(event) => url.set({ agent: event.target.value, page: null })}>
              <option value="">{t('contracts.allAgents')}</option>
              {pickerRows(tree.data?.items ?? []).map((row) => (
                <option key={row.agent.agentCode} value={row.agent.agentCode}>
                  {pickerLabel(row)}
                </option>
              ))}
            </Select>
          </FilterField>
        )}
        <FilterField label={t('contracts.col.tier')} className="sm:w-44 sm:flex-none">
          <Select value={tier} onChange={(event) => url.set({ tier: event.target.value, page: null })}>
            <option value="">{t('clients.allTiers')}</option>
            {CLIENT_TIERS.map((value) => (
              <option key={value} value={value}>
                {value}
              </option>
            ))}
          </Select>
        </FilterField>
        <ClearFilters active={filtered} onClear={() => url.set({ q: null, tier: null, agent: null, page: null })} />
        {canExport && (
          <span className="sm:ml-auto">
            <Button variant="secondary" disabled={exportFile.isPending || total === 0} onClick={() => exportFile.mutate()}>
              <Download aria-hidden size={16} />
              {t('contracts.export')}
            </Button>
          </span>
        )}
      </FilterBand>

      <Card>
        {contracts.isPending && <Spinner />}
        {contracts.isError && <Alert className="m-4">{errorMessage(contracts.error)}</Alert>}
        {contracts.data && items.length === 0 && <EmptyState>{filtered ? t('contracts.noMatch') : t('contracts.empty')}</EmptyState>}
        {contracts.data && items.length > 0 && (
          <>
            <DataTable<ContractGroup>
              rows={items}
              rowKey="key"
              loading={contracts.isPlaceholderData}
              minWidth={3196}
              expandable={{
                expandedRowKeys: open as string[],
                onExpandedRowsChange: (keys) => setOpen(keys.map(String)),
                expandedRowRender: (row) => <OwnerPolicies policies={row.policies} />,
                // Decided 04/12/2026 (owner): no + column; "n hợp đồng" opens the row
                showExpandColumn: false,
              }}
              // The owner's columns of the file (13-28), once per owner; only STT and the name stay in view
              columns={[
                { key: 'no', title: t('contracts.col.no'), width: 64, align: 'right', fixed: wide ? 'left' : undefined, className: 'tabular-nums text-ink-meta', render: (_value, _row, index) => offset + index + 1 },
                {
                  key: 'holder',
                  title: t('contracts.col.holder'),
                  width: 240,
                  fixed: wide ? 'left' : undefined,
                  render: (_value, row) =>
                    row.holderClientId ? (
                      <TruncatedText text={row.holderName ?? ''}>
                        <Link to={`/clients/${row.holderClientId}`} className="font-medium text-primary hover:underline">
                          {row.holderName}
                        </Link>
                      </TruncatedText>
                    ) : (
                      <TextCell value={row.holderName} />
                    ),
                },
                {
                  key: 'count',
                  title: t('contracts.col.count'),
                  width: 136,
                  align: 'right',
                  render: (_value, row) => (
                    <button
                      type="button"
                      aria-expanded={open.includes(row.key)}
                      onClick={() => setOpen((keys) => (keys.includes(row.key) ? keys.filter((key) => key !== row.key) : [...keys, row.key]))}
                      className="cursor-pointer text-primary tabular-nums hover:underline"
                    >
                      {t('contracts.policyCount', { count: row.policyCount })}
                    </button>
                  ),
                },
                { key: 'code', title: t('contracts.col.code'), width: 136, className: 'tabular-nums', render: (_value, row) => <TextCell value={row.holder?.successCode} /> },
                { key: 'phone', title: t('contracts.col.phone'), width: 180, render: (_value, row) => (row.holder?.phone ? <PhoneLine phone={row.holder.phone} name={row.holderName ?? ''} label={false} /> : <NotSet />) },
                { key: 'tier', title: t('contracts.col.tier'), width: 140, render: (_value, row) => (row.holder?.tier ? <TierBadge tier={row.holder.tier} /> : <NotSet />) },
                { key: 'active', title: t('contracts.col.active'), width: 124, align: 'right', className: 'tabular-nums', render: (_value, row) => row.holder?.activePolicies ?? <NotSet /> },
                { key: 'lapsed', title: t('contracts.col.lapsed'), width: 124, align: 'right', className: 'tabular-nums', render: (_value, row) => row.holder?.lapsedPolicies ?? <NotSet /> },
                { key: 'dob', title: t('contracts.col.dob'), width: 116, className: DATE, render: (_value, row) => showDate(row.holder?.dob) ?? <NotSet /> },
                { key: 'gender', title: t('contracts.col.gender'), width: 96, render: (_value, row) => <TextCell value={row.holder?.gender} /> },
                { key: 'marital', title: t('contracts.col.marital'), width: 160, render: (_value, row) => <TextCell value={row.holder?.maritalStatus} /> },
                { key: 'email', title: t('contracts.col.email'), width: 200, render: (_value, row) => <TextCell value={row.holder?.email} /> },
                { key: 'homePhone', title: t('contracts.col.homePhone'), width: 140, render: (_value, row) => <TextCell value={row.holder?.homePhone} /> },
                { key: 'address', title: t('contracts.col.address'), width: 240, render: (_value, row) => <TextCell value={row.holder?.address} /> },
                { key: 'dconnect', title: t('contracts.col.dconnect'), width: 140, render: (_value, row) => yesNo(row.holder?.usesDconnect ?? null) ?? <NotSet /> },
                { key: 'dconnectAt', title: t('contracts.col.dconnectAt'), width: 190, className: DATE, render: (_value, row) => (row.holder?.dconnectLastLoginAt ? formatDateTime(row.holder.dconnectLastLoginAt) : <NotSet />) },
                { key: 'ekyc', title: t('contracts.col.ekyc'), width: 124, render: (_value, row) => yesNo(row.holder?.ekycRegistered ?? null) ?? <NotSet /> },
                { key: 'ekycAt', title: t('contracts.col.ekycAt'), width: 180, className: DATE, render: (_value, row) => (row.holder?.ekycRegisteredAt ? formatDateTime(row.holder.ekycRegisteredAt) : <NotSet />) },
                { key: 'care', title: t('contracts.col.care'), width: 260, render: (_value, row) => <TextCell value={row.holder?.careInfo} /> },
              ]}
            />
            <Pagination page={contracts.data.page} pageSize={contracts.data.pageSize} total={contracts.data.total} onPage={url.setPage} onPageSize={url.setPageSize} />
          </>
        )}
      </Card>
    </>
  )
}
