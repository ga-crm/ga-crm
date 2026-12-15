import { useMutation, useQuery } from '@tanstack/react-query'
import { Columns3, Download } from 'lucide-react'
import { useState } from 'react'
import type { ReactNode } from 'react'
import { DropdownMenu, DropdownMenuCheckboxItem, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/shadcn/dropdown-menu'
import { CLIENT_ACTIONS_WIDTH, ClientRowActions } from './ClientRowActions'
import { Link } from 'react-router-dom'
import { hasPermission, overseesLine, runsGa } from '../auth/access'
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
import type { ContractGroup, ContractPolicy, ListSignal } from '../lib/types'
import { useListSearch } from '../lib/useListSearch'
import { usePrefetchNextPage } from '../lib/usePrefetchNextPage'
import { useLeaveEmptyPage, useUrlState } from '../lib/useUrlState'
import { DataTable } from './DataTable'
import { fitTitles } from '../lib/columnTitles'
import type { DataColumns } from './DataTable'
import { Alert, Button, Card, ClearFilters, EmptyState, FilterBand, FilterField, NotSet, Pagination, PhoneLine, SearchInput, Select, Spinner, TruncatedText } from './ui'
import { figureCell, policyStatus, statusCell, yesNoStatus } from '../lib/statusCell'
import { TierText } from './TierBadge'

/** A free text cell on one line; decided 04/12/2026: a cut text shows whole in a tooltip. */
function TextCell({ value }: { value: string | number | null | undefined }) {
  return value === null || value === undefined || value === '' ? <NotSet /> : <TruncatedText text={String(value)} />
}

const DATE = 'whitespace-nowrap text-ink-meta'


/** One policy of the list, with its owner's group and where it stands in the owner's run of rows. */
interface ContractLine {
  key: string
  group: ContractGroup
  policy: ContractPolicy
  /** The owner's STT on the page. */
  no: number
  /** Rows the owner's merged cells span on their first policy; 0 on the others. */
  span: number
}

/** Decided 07/12/2026 (owner): names read from the left, the policy number and client code sit in the middle, everything else on the right. */
const LEFT_COLUMNS = new Set(['holder', 'insured'])
const CENTER_COLUMNS = new Set(['policyNo', 'code'])

/** The file's columns, each wide enough for its title and aligned as decided. */
function fileColumns<T>(columns: DataColumns<T>): DataColumns<T> {
  return fitTitles(columns.map((column) => {
    const key = String(column.key)
    return { ...column, align: LEFT_COLUMNS.has(key) ? 'left' : CENTER_COLUMNS.has(key) ? 'center' : 'right' }
  }))
}

const money = (value: number | null) => (value === null ? <NotSet /> : formatVnd(value))
const MONEY = 'tabular-nums whitespace-nowrap'

/** The columns the list starts with; the others are a tick away in "Cột hiển thị". */
const DEFAULT_COLUMNS = ['no', 'holder', 'count', 'policyNo', 'insured', 'status', 'effective', 'base', 'phone', 'tier', 'unpaid', 'apl', 'actions']
/** Always shown: who the row is and what can be done with it. */
const LOCKED_COLUMNS = new Set(['no', 'holder', 'actions'])
const COLUMNS_KEY = 'ga-crm.contracts.columns'

/** The columns this browser chose to show, remembered for the next visit. */
function useShownColumns(): [ReadonlySet<string>, (next: ReadonlySet<string> | null) => void] {
  const [shown, setShown] = useState<ReadonlySet<string>>(() => {
    try {
      const saved: unknown = JSON.parse(localStorage.getItem(COLUMNS_KEY) ?? 'null')
      if (Array.isArray(saved) && saved.every((key) => typeof key === 'string')) return new Set([...saved, ...LOCKED_COLUMNS])
    } catch {
      // A broken value falls back to the default
    }
    return new Set(DEFAULT_COLUMNS)
  })
  const save = (next: ReadonlySet<string> | null) => {
    const value = next ?? new Set(DEFAULT_COLUMNS)
    if (next) localStorage.setItem(COLUMNS_KEY, JSON.stringify([...value]))
    else localStorage.removeItem(COLUMNS_KEY)
    setShown(value)
  }
  return [shown, save]
}

/**
 * Decided 16/12/2026 (owner, client list layout A): the client file has 30 columns; the list starts
 * with the main ones and the rest are ticked on here.
 */
function ColumnPicker({ columns, shown, onChange }: { columns: { key: string; title: ReactNode }[]; shown: ReadonlySet<string>; onChange: (next: ReadonlySet<string> | null) => void }) {
  const optional = columns.filter((column) => !LOCKED_COLUMNS.has(column.key))
  return (
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger asChild>
        <Button variant="secondary">
          <Columns3 aria-hidden size={16} />
          {t('contracts.columns', { shown: optional.filter((column) => shown.has(column.key)).length, total: optional.length })}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="max-h-96 min-w-60 overflow-y-auto border-hairline bg-canvas text-ink-body">
        {optional.map((column) => (
          <DropdownMenuCheckboxItem
            key={column.key}
            checked={shown.has(column.key)}
            // Keep the menu open: several columns are usually ticked in a row
            onSelect={(event) => event.preventDefault()}
            onCheckedChange={(on) => {
              const next = new Set(shown)
              if (on) next.add(column.key)
              else next.delete(column.key)
              onChange(next)
            }}
            className="min-h-11 cursor-pointer text-caption md:min-h-9"
          >
            {column.title}
          </DropdownMenuCheckboxItem>
        ))}
        <DropdownMenuSeparator className="bg-band" />
        <DropdownMenuItem className="min-h-11 cursor-pointer text-caption md:min-h-9" onSelect={() => onChange(null)}>
          {t('contracts.columnsDefault')}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

/**
 * Decided 03/12/2026 (owner): the client list as the insurer's client file ("Danh sách hợp đồng còn
 * hiệu lực cá nhân"), in its columns and order. Decided 04/12/2026 (owner): one row per policy owner
 * (bên mua), by name, with their details once and how many policies they own. Decided 07/12/2026
 * (owner): the table shows every column of the file at once (decided 10/12/2026: its 30 columns), a policy per line, the owner's
 * cells merged across their policies as the insurer's report does; pages still hold whole owners.
 * Contact data shows only for the clients the viewer looks after (PDP-3).
 */
export function ContractList({
  ownerCode,
  signal,
  viewToggle,
}: {
  /** Decided 06/12/2026: "Data khách hàng của tôi": only this agent's policies, no picker. */
  ownerCode?: string | null
  /** SIG-1 (decided 16/12/2026, owner): the tab the page has open, shared with the list by client. */
  signal: ListSignal | ''
  /** The page's switch between the two ways of listing, at the end of the filters. */
  viewToggle: ReactNode
}) {
  const { data: me } = useMe()
  const url = useUrlState()
  const search = useListSearch(url)
  const tier = url.oneOf('tier', CLIENT_TIERS)
  // Only who sees every policy filters by agent; an agent's list is their own. Decided 15/12/2026:
  // a line manager's list is their line's, by agent of the line
  const canPickAgent = (runsGa(me) || overseesLine(me)) && !ownerCode
  const tree = useQuery({ ...queries.agentTree(), enabled: canPickAgent })
  const agent = ownerCode ?? (canPickAgent ? url.get('agent') : '')
  const params = { page: url.page, pageSize: url.pageSize, q: search.committed, tier, agent: agent || undefined, signal: signal || undefined }
  const [shown, setShown] = useShownColumns()
  const contracts = useQuery(queries.contracts(params))
  usePrefetchNextPage(queries.contracts, params, contracts.data)
  useLeaveEmptyPage(url, contracts.data?.items.length)
  const items = contracts.data?.items ?? []
  const total = contracts.data?.total ?? 0
  const filtered = !!(search.input || tier || (canPickAgent && agent))
  const wide = !useIsMobile()
  const offset = (url.page - 1) * url.pageSize
  const lines: ContractLine[] = items.flatMap((group, index) =>
    group.policies.map((policy, at) => ({ key: `${group.key}:${policy.policyNo}`, group, policy, no: offset + index + 1, span: at === 0 ? group.policies.length : 0 })),
  )
  // The owner's cells are written once, over all their policies
  const owner = { onCell: (line: ContractLine) => ({ rowSpan: line.span }) }

  const canExport = hasPermission(me, 'exports.data')
  const exportFile = useMutation({
    mutationFn: () => api.download('/clients/contracts/export.xlsx', { q: search.committed, tier, agent: agent || undefined, signal: signal || undefined }),
    onSuccess: () => toast.success(t('toast.contractsExported', { count: total }), t('toast.contractsExportedDetail')),
    onError: (error) => toast.error(t('toast.contractsExportFailed'), errorMessage(error)),
  })

  // Decided 10/12/2026: the file's 30 columns in its order; STT, the owner and their policy count stay in view on desktop
  const columns: DataColumns<ContractLine> = fileColumns([
    { key: 'no', title: t('contracts.col.no'), width: 64, align: 'right', fixed: wide ? 'left' : undefined, className: 'tabular-nums text-ink-meta', ...owner, render: (_value, line) => line.no },
    {
      key: 'holder',
      title: t('contracts.col.holder'),
      width: 220,
      fixed: wide ? 'left' : undefined,
      ...owner,
      render: (_value, { group }) =>
        group.holderClientId ? (
          <TruncatedText text={group.holderName ?? ''}>
            <Link to={`/clients/${group.holderClientId}`} className="font-medium text-primary hover:underline">
              {group.holderName}
            </Link>
          </TruncatedText>
        ) : (
          <TextCell value={group.holderName} />
        ),
    },
    { key: 'count', title: t('contracts.col.count'), width: 120, align: 'right', fixed: wide ? 'left' : undefined, className: 'tabular-nums', ...owner, render: (_value, { group }) => t('contracts.policyCount', { count: group.policyCount }) },
    { key: 'policyNo', title: t('contracts.col.policyNo'), width: 116, className: 'tabular-nums', render: (_value, { group, policy }) =>
        // Decided 07/12/2026 (owner): the number opens the policy's details on the owner's page
        group.holderClientId ? (
          <Link
            to={`/clients/${group.holderClientId}?tab=policies&no=${encodeURIComponent(policy.policyNo)}`}
            title={t('clients.openPolicy', { no: policy.policyNo })}
            className="text-primary hover:underline"
          >
            {policy.policyNo}
          </Link>
        ) : (
          policy.policyNo
        ),
    },
    { key: 'insured', title: t('contracts.col.insured'), width: 200, render: (_value, { policy }) => <TextCell value={policy.insuredName} /> },
    // Decided 16/12/2026 (owner, table layout B): in force in green text, lapsed or ended filled red
    { key: 'status', title: t('contracts.col.status'), width: 150, ...statusCell<ContractLine>(({ policy }) => policyStatus(policy.status), () => <NotSet />) },
    { key: 'effective', title: t('contracts.col.effective'), width: 116, className: DATE, render: (_value, { policy }) => showDate(policy.effectiveDate) ?? <NotSet /> },
    { key: 'maturity', title: t('contracts.col.maturity'), width: 116, className: DATE, render: (_value, { policy }) => showDate(policy.maturityDate) ?? <NotSet /> },
    { key: 'split', title: t('contracts.col.split'), width: 128, align: 'right', className: 'tabular-nums whitespace-nowrap', render: (_value, { policy }) => (policy.splitPercent === null ? <NotSet /> : `${policy.splitPercent}%`) },
    { key: 'frequency', title: t('contracts.col.frequency'), width: 130, render: (_value, { policy }) => <TextCell value={policy.premiumFrequency} /> },
    { key: 'planned', title: t('contracts.col.planned'), width: 150, align: 'right', className: MONEY, render: (_value, { policy }) => money(policy.plannedPremiumVnd) },
    { key: 'base', title: t('contracts.col.base'), width: 180, align: 'right', className: MONEY, render: (_value, { policy }) => money(policy.basePremiumVnd) },
    { key: 'beneficiary', title: t('contracts.col.beneficiary'), width: 140, render: (_value, { policy }) => yesNo(policy.hasBeneficiary) ?? <NotSet /> },
    { key: 'code', title: t('contracts.col.code'), width: 128, className: 'tabular-nums', ...owner, render: (_value, { group }) => <TextCell value={group.holder?.successCode} /> },
    // PDP-3: the phone, email, address and care note come masked unless the viewer looks after the owner or runs the GA
    { key: 'phone', title: t('contracts.col.phone'), width: 170, ...owner, render: (_value, { group }) => (group.holder?.phone ? (
        <span className="flex justify-end">
          <PhoneLine phone={group.holder.phone} name={group.holderName ?? ''} label={false} />
        </span>
      ) : (
        <NotSet />
      )) },
    // Decided 16/12/2026 (owner, client list layout A): the tier colours its icon, the cell stays white
    { key: 'tier', title: t('contracts.col.tier'), width: 130, ...owner, render: (_value, { group }) => (group.holder?.tier ? <TierText tier={group.holder.tier} /> : <NotSet />) },
    { key: 'active', title: t('contracts.col.active'), width: 150, className: 'tabular-nums', ...owner, render: (_value, { group }) => group.holder?.activePolicies ?? <NotSet /> },
    { key: 'lapsed', title: t('contracts.col.lapsed'), width: 150, ...figureCell<ContractLine>(({ group }) => group.holder?.lapsedPolicies, 'red', { cell: owner.onCell }) },
    { key: 'dob', title: t('contracts.col.dob'), width: 112, className: DATE, ...owner, render: (_value, { group }) => showDate(group.holder?.dob) ?? <NotSet /> },
    { key: 'gender', title: t('contracts.col.gender'), width: 100, ...owner, render: (_value, { group }) => <TextCell value={group.holder?.gender} /> },
    { key: 'marital', title: t('contracts.col.marital'), width: 150, ...owner, render: (_value, { group }) => <TextCell value={group.holder?.maritalStatus} /> },
    { key: 'email', title: t('contracts.col.email'), width: 200, ...owner, render: (_value, { group }) => <TextCell value={group.holder?.email} /> },
    { key: 'address', title: t('contracts.col.address'), width: 240, ...owner, render: (_value, { group }) => <TextCell value={group.holder?.address} /> },
    { key: 'dconnect', title: t('contracts.col.dconnect'), width: 150, className: 'whitespace-nowrap', ...statusCell<ContractLine>(({ group }) => yesNoStatus(group.holder?.usesDconnect), () => <NotSet />, owner.onCell) },
    { key: 'dconnectAt', title: t('contracts.col.dconnectAt'), width: 200, className: DATE, ...owner, render: (_value, { group }) => (group.holder?.dconnectLastLoginAt ? formatDateTime(group.holder.dconnectLastLoginAt) : <NotSet />) },
    { key: 'ekyc', title: t('contracts.col.ekyc'), width: 136, className: 'whitespace-nowrap', ...statusCell<ContractLine>(({ group }) => yesNoStatus(group.holder?.ekycRegistered), () => <NotSet />, owner.onCell) },
    { key: 'ekycAt', title: t('contracts.col.ekycAt'), width: 170, className: DATE, ...owner, render: (_value, { group }) => (group.holder?.ekycRegisteredAt ? formatDateTime(group.holder.ekycRegisteredAt) : <NotSet />) },
    { key: 'care', title: t('contracts.col.care'), width: 240, ...owner, render: (_value, { group }) => <TextCell value={group.holder?.careInfo} /> },
    { key: 'province', title: t('contracts.col.province'), width: 170, ...owner, render: (_value, { group }) => <TextCell value={group.holder?.province} /> },
    // Decided 16/12/2026 (owner, table layout B): premium owed fills red, an automatic premium loan amber
    { key: 'unpaid', title: t('contracts.col.unpaid'), width: 180, align: 'right', className: MONEY, ...figureCell<ContractLine>(({ policy }) => policy.unpaidPremiumVnd, 'red', { money: true }) },
    { key: 'apl', title: t('contracts.col.apl'), width: 160, align: 'right', className: MONEY, ...figureCell<ContractLine>(({ policy }) => policy.aplDebtVnd, 'amber', { money: true }) },
  ])
  // Decided 10/12/2026 (owner): the owner's page and, for whoever may change the client (CUS-6), its
  // edit form, once per owner beside their merged cells; kept in view on the right on desktop.
  // Decided 16/12/2026 (owner, client list layout A): the eye and the menu of the list by client
  columns.push({
    key: 'actions',
    title: t('common.actions'),
    width: CLIENT_ACTIONS_WIDTH,
    align: 'center',
    fixed: wide ? 'right' : undefined,
    ...owner,
    render: (_value, { group }) => group.holderClientId && <ClientRowActions clientId={group.holderClientId} name={group.holderName ?? ''} canEdit={group.canEdit} />,
  })
  const visible = columns.filter((column) => shown.has(String(column.key)))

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
        <span className="flex flex-wrap items-center gap-2 sm:ml-auto">
          <ColumnPicker columns={columns.map((column) => ({ key: String(column.key), title: column.title as ReactNode }))} shown={shown} onChange={setShown} />
          {canExport && (
            <Button variant="secondary" disabled={exportFile.isPending || total === 0} onClick={() => exportFile.mutate()}>
              <Download aria-hidden size={16} />
              {t('contracts.export')}
            </Button>
          )}
          {viewToggle}
        </span>
      </FilterBand>

      <Card>
        {contracts.isPending && <Spinner />}
        {contracts.isError && <Alert className="m-4">{errorMessage(contracts.error)}</Alert>}
        {contracts.data && items.length === 0 && <EmptyState>{filtered ? t('contracts.noMatch') : t('contracts.empty')}</EmptyState>}
        {contracts.data && items.length > 0 && (
          <>
            <DataTable<ContractLine>
              rows={lines}
              rowKey="key"
              loading={contracts.isPlaceholderData}
              minWidth={visible.reduce((sum, column) => sum + Number(column.width ?? 0), 0)}
              columns={visible}
            />
            <Pagination page={contracts.data.page} pageSize={contracts.data.pageSize} total={contracts.data.total} onPage={url.setPage} onPageSize={url.setPageSize} />
          </>
        )}
      </Card>
    </>
  )
}
