import { useMutation, useQuery } from '@tanstack/react-query'
import { Download, Eye, Pencil } from 'lucide-react'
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
import type { ContractGroup, ContractPolicy } from '../lib/types'
import { useListSearch } from '../lib/useListSearch'
import { usePrefetchNextPage } from '../lib/usePrefetchNextPage'
import { useLeaveEmptyPage, useUrlState } from '../lib/useUrlState'
import { DataTable } from './DataTable'
import { fitTitles } from '../lib/columnTitles'
import type { DataColumns } from './DataTable'
import { TierBadge } from './TierBadge'
import { Alert, Button, Card, ClearFilters, Dialog, DialogBody, EmptyState, FilterBand, FilterField, IconButton, IconLink, NotSet, Pagination, PhoneLine, SearchInput, Select, Spinner, TruncatedText } from './ui'
import { EditClientForm } from './ClientForms'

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

/**
 * Decided 10/12/2026 (owner): a row's pencil edits the client over the list, the form of the client
 * page, without leaving it. The client is fetched by the id in the URL, so a reload keeps it open.
 */
function EditClientDialog({ id, onClose }: { id: string | null; onClose: () => void }) {
  const client = useQuery({ ...queries.client(id ?? ''), enabled: !!id })
  const detail = id ? client.data : undefined
  return (
    <Dialog size="xl" title={detail ? t('clients.editTitle', { name: detail.client.name }) : t('contracts.editClient')} open={!!id} onClose={onClose}>
      {detail?.canEdit ? (
        <EditClientForm key={detail.client.id} detail={detail} onClose={onClose} />
      ) : (
        <DialogBody className="pb-4">
          {client.isError ? <Alert>{errorMessage(client.error)}</Alert> : detail ? <Alert>{t('errors.forbidden')}</Alert> : <Spinner />}
        </DialogBody>
      )}
    </Dialog>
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
export function ContractList({ ownerCode }: { /** Decided 06/12/2026: "Data khách hàng của tôi": only this agent's policies, no picker. */ ownerCode?: string | null }) {
  const { data: me } = useMe()
  const url = useUrlState()
  const search = useListSearch(url)
  const tier = url.oneOf('tier', CLIENT_TIERS)
  // Only who sees every policy filters by agent; an agent's list is their own. Decided 15/12/2026:
  // a line manager's list is their line's, by agent of the line
  const canPickAgent = (runsGa(me) || overseesLine(me)) && !ownerCode
  const tree = useQuery({ ...queries.agentTree(), enabled: canPickAgent })
  const agent = ownerCode ?? (canPickAgent ? url.get('agent') : '')
  const params = { page: url.page, pageSize: url.pageSize, q: search.committed, tier, agent: agent || undefined }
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
    mutationFn: () => api.download('/clients/contracts/export.xlsx', { q: search.committed, tier, agent: agent || undefined }),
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
    { key: 'status', title: t('contracts.col.status'), width: 130, render: (_value, { policy }) => <TextCell value={policy.status} /> },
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
    { key: 'tier', title: t('contracts.col.tier'), width: 130, ...owner, render: (_value, { group }) => (group.holder?.tier ? <TierBadge tier={group.holder.tier} /> : <NotSet />) },
    { key: 'active', title: t('contracts.col.active'), width: 150, className: 'tabular-nums', ...owner, render: (_value, { group }) => group.holder?.activePolicies ?? <NotSet /> },
    { key: 'lapsed', title: t('contracts.col.lapsed'), width: 150, className: 'tabular-nums', ...owner, render: (_value, { group }) => group.holder?.lapsedPolicies ?? <NotSet /> },
    { key: 'dob', title: t('contracts.col.dob'), width: 112, className: DATE, ...owner, render: (_value, { group }) => showDate(group.holder?.dob) ?? <NotSet /> },
    { key: 'gender', title: t('contracts.col.gender'), width: 100, ...owner, render: (_value, { group }) => <TextCell value={group.holder?.gender} /> },
    { key: 'marital', title: t('contracts.col.marital'), width: 150, ...owner, render: (_value, { group }) => <TextCell value={group.holder?.maritalStatus} /> },
    { key: 'email', title: t('contracts.col.email'), width: 200, ...owner, render: (_value, { group }) => <TextCell value={group.holder?.email} /> },
    { key: 'address', title: t('contracts.col.address'), width: 240, ...owner, render: (_value, { group }) => <TextCell value={group.holder?.address} /> },
    { key: 'dconnect', title: t('contracts.col.dconnect'), width: 150, className: 'whitespace-nowrap', ...owner, render: (_value, { group }) => yesNo(group.holder?.usesDconnect ?? null) ?? <NotSet /> },
    { key: 'dconnectAt', title: t('contracts.col.dconnectAt'), width: 200, className: DATE, ...owner, render: (_value, { group }) => (group.holder?.dconnectLastLoginAt ? formatDateTime(group.holder.dconnectLastLoginAt) : <NotSet />) },
    { key: 'ekyc', title: t('contracts.col.ekyc'), width: 136, className: 'whitespace-nowrap', ...owner, render: (_value, { group }) => yesNo(group.holder?.ekycRegistered ?? null) ?? <NotSet /> },
    { key: 'ekycAt', title: t('contracts.col.ekycAt'), width: 170, className: DATE, ...owner, render: (_value, { group }) => (group.holder?.ekycRegisteredAt ? formatDateTime(group.holder.ekycRegisteredAt) : <NotSet />) },
    { key: 'care', title: t('contracts.col.care'), width: 240, ...owner, render: (_value, { group }) => <TextCell value={group.holder?.careInfo} /> },
    { key: 'province', title: t('contracts.col.province'), width: 170, ...owner, render: (_value, { group }) => <TextCell value={group.holder?.province} /> },
    { key: 'unpaid', title: t('contracts.col.unpaid'), width: 180, align: 'right', className: MONEY, render: (_value, { policy }) => money(policy.unpaidPremiumVnd) },
    { key: 'apl', title: t('contracts.col.apl'), width: 160, align: 'right', className: MONEY, render: (_value, { policy }) => money(policy.aplDebtVnd) },
  ])
  // Decided 10/12/2026 (owner): the owner's page and, for whoever may change the client (CUS-6), its
  // edit form, once per owner beside their merged cells; kept in view on the right on desktop
  columns.push({
    key: 'actions',
    title: t('common.actions'),
    width: 112,
    align: 'center',
    fixed: wide ? 'right' : undefined,
    ...owner,
    render: (_value, { group }) =>
      group.holderClientId && (
        <span className="inline-flex items-center gap-1">
          <IconLink to={`/clients/${group.holderClientId}`} label={t('contracts.openClient')}>
            <Eye className="size-4" aria-hidden />
          </IconLink>
          {group.canEdit && (
            <IconButton label={t('contracts.editClient')} onClick={() => url.set({ editClient: group.holderClientId }, { push: true })}>
              <Pencil className="size-4" aria-hidden />
            </IconButton>
          )}
        </span>
      ),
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
            <DataTable<ContractLine>
              rows={lines}
              rowKey="key"
              loading={contracts.isPlaceholderData}
              minWidth={columns.reduce((sum, column) => sum + Number(column.width ?? 0), 0)}
              columns={columns}
            />
            <Pagination page={contracts.data.page} pageSize={contracts.data.pageSize} total={contracts.data.total} onPage={url.setPage} onPageSize={url.setPageSize} />
          </>
        )}
      </Card>
      <EditClientDialog id={url.get('editClient') || null} onClose={() => url.set({ editClient: null })} />
    </>
  )
}
