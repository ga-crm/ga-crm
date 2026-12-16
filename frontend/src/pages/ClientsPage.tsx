import { VerifiedMark } from '../components/VerifiedMark'
import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { Cake, CalendarClock, CircleOff, FileText, FileUp, Hourglass, Plus, Wallet, UserX, UsersRound, Info } from 'lucide-react'
import { cn } from '@/lib/utils'
import { CLIENT_ACTIONS_WIDTH, ClientRowActions, EditClientDialog } from '../components/ClientRowActions'
import type { CellTone } from '../lib/cellTones'
import type { LucideIcon } from 'lucide-react'
import { Link, useNavigate } from 'react-router-dom'
import { ClientAssignDialog } from '../components/ClientAssignDialog'
import { CreateClientForm } from '../components/ClientForms'
import { hasPermission, hasRole, overseesLine, runsGa } from '../auth/access'
import { useMe } from '../auth/useMe'
import { DataTable } from '../components/DataTable'
import type { DataColumns } from '../components/DataTable'
import { columnsWidth, fitTitles } from '../lib/columnTitles'
import { ContractList } from '../components/ContractList'
import { Alert, Badge, Button, Card, Container, Dialog, ClearFilters, EmptyState, FilterBand, FilterField, NotSet, PageHeader, Pagination, PhoneLine, SearchInput, Segmented, Select, Spinner, TabBar, LinkButton } from '../components/ui'
import { t, tDynamic } from '../i18n'
import { errorMessage } from '../lib/api'
import { canImport } from '../lib/nav'
import { queries } from '../lib/queries'
import { CLIENT_TIERS, LIST_SIGNALS } from '../lib/types'
import type { ClientRow, ListSignal } from '../lib/types'
import { useListSearch } from '../lib/useListSearch'
import { usePrefetchNextPage } from '../lib/usePrefetchNextPage'
import { useLeaveEmptyPage, useUrlState } from '../lib/useUrlState'
import { pickerLabel, pickerRows } from '../lib/agentTree'
import { badgeStatus, figureCell, statusCell } from '../lib/statusCell'
import { TierText } from '../components/TierBadge'
import { NoticeListFilter } from '../components/NoticeListFilter'
import { readNotice } from '../lib/noticeFilter'
import { DueDay } from '../components/DueDate'

/** CUS-14: name, the policies the client is on with their roles, tier and the phone the GA keeps. */
/** The client, first in the row: their name, then the phone with a button that copies it. */
function ClientCell({ client }: { client: ClientRow }) {
  return (
    <span className="block min-w-0">
      <span className="flex min-w-0 items-center gap-1">
        <Link to={`/clients/${client.id}`} title={client.name} className="truncate font-medium text-primary hover:underline">
          {client.name}
        </Link>
        {/* Decided 30/11/2026: the verified check of the client's page, on the list too */}
        {client.verified && <VerifiedMark size={16} />}
      </span>
      {/* Decided 16/12/2026 (owner, client list layout A): the client code under the name */}
      {client.successCode && <span className="block text-caption text-ink-meta tabular-nums">{t('clients.codeShort', { code: client.successCode })}</span>}
    </span>
  )
}

/** SIG-1: the tone a tab's count takes when it has something in it. */
const TAB_TONES: Record<ListSignal, CellTone> = { due: 'amber', debt: 'red', maturity: 'violet', birthday: 'blue', lapsed: 'red' }

/** A tab's count: in its tone when there is something to do, grey at zero. */
function TabCount({ signal, count }: { signal: ListSignal | ''; count: number }) {
  if (!signal || count === 0) return <span className="ml-1 text-ink-meta tabular-nums">({count})</span>
  return (
    <span className={cn('ml-1.5 rounded-sm px-1.5 font-medium tabular-nums', `cell-tone-${TAB_TONES[signal]}`)} style={{ background: 'var(--tone-band)', color: 'var(--tone-ink)' }}>
      {count}
    </span>
  )
}

/**
 * Each contract the client is on, by its number. Decided 29/11/2026: no roles under it; the number
 * opens the policy's details on the client page.
 */
function PoliciesCell({ client }: { client: ClientRow }) {
  if (client.policies.length === 0) return <NotSet />
  return (
    <span className="flex flex-wrap gap-x-3 gap-y-1">
      {client.policies.map((policy) => (
        <Link
          key={policy.policyNo}
          to={`/clients/${client.id}?tab=policies&no=${encodeURIComponent(policy.policyNo)}`}
          title={t('clients.openPolicy', { no: policy.policyNo })}
          className="text-primary tabular-nums hover:underline"
        >
          {policy.policyNo}
        </Link>
      ))}
    </span>
  )
}

/** Decided 29/11/2026: each signal tag has its own icon. */
const SIGNAL_ICONS: Partial<Record<(typeof LIST_SIGNALS)[number], LucideIcon>> = {
  due: CalendarClock,
  debt: Wallet,
  maturity: Hourglass,
  birthday: Cake,
  lapsed: CircleOff,
}

/** SIG-1 + CUS-14: the signal labels of a row. */
function SignalFlags({ client }: { client: ClientRow }) {
  const flags = LIST_SIGNALS.filter((signal) => client[signal])
  if (flags.length === 0) return <NotSet tag>{t('common.noSignals')}</NotSet>
  return (
    <span className="flex flex-wrap gap-1">
      {flags.map((signal) => (
        <Badge key={signal} tone={signal === 'debt' || signal === 'lapsed' ? 'warning' : signal === 'birthday' ? 'notable' : 'info'} icon={SIGNAL_ICONS[signal]}>
          {tDynamic(`clients.flag.${signal}`, signal)}
        </Badge>
      ))}
    </span>
  )
}

/** ASG-1: one assignment takes at most this many clients. */
const MAX_ASSIGN = 200

/** Section 16.6 */
export function ClientsPage() {
  const { data: me } = useMe()
  const navigate = useNavigate()
  const url = useUrlState()
  const creating = url.get('create') === '1'
  const search = useListSearch(url)
  const tier = url.oneOf('tier', CLIENT_TIERS)
  // CUS-14: "Khách hàng của" is hidden from a FC, whose book is only their own
  // Changed 27/11/2026: only who sees every client filters by owner
  // Decided 06/12/2026 (owner): the GA director and Admin keep two books apart: "Data khách hàng của
  // tôi" (the clients they imported or hold) and "Tổng data của GA" (everyone's). Contact data stays
  // with whoever holds the client in both (PDP-3)
  // Decided 15/12/2026 (owner): a line manager has the same two books, "of mine" and "of my line"
  const runs = runsGa(me)
  const line = !runs && overseesLine(me)
  const mine = (runs || line) && url.oneOf('scope', ['all']) !== 'all'
  const canPickAgents = (runs || line) && !mine
  const tree = useQuery({ ...queries.agentTree(), enabled: canPickAgents })
  // CUS-7: the API starts anyone but the director and Admin from their own book, so the line asks for it
  const agents = mine ? 'MINE' : canPickAgents ? url.get('agents') || (line ? 'ALL' : '') : ''

  const signal = url.oneOf('signal', LIST_SIGNALS)
  // Decided 03/12/2026 (owner): the client file's layout, a policy per row. Decided 16/12/2026 (owner,
  // client list layout A): the page opens on the list by client; the file's layout is one click away,
  // and the tabs work on both
  const byClient = url.oneOf('view', ['contracts']) !== 'contracts'
  // Decided 16/12/2026 (owner): opened from a notice, the list shows the clients it is about
  const notice = readNotice(url.get('notice'))
  const params = { page: url.page, pageSize: url.pageSize, q: search.committed, tier, agents: agents || undefined, signal: signal || undefined, notice: notice || undefined }
  const clients = useQuery({ ...queries.clients(params), enabled: byClient })
  // SIG-1: the tabs count the same "Khách hàng của" as the list; on the contract list, its agent
  const contractAgent = mine ? (me?.user.agentCode ?? undefined) : canPickAgents ? url.get('agent') || undefined : undefined
  const clientCounts = useQuery({ ...queries.clientCounts(agents || undefined), enabled: byClient })
  const contractCounts = useQuery({ ...queries.contractCounts(contractAgent), enabled: !byClient })
  const counts = byClient ? clientCounts : contractCounts
  usePrefetchNextPage(queries.clients, params, clients.data)
  useLeaveEmptyPage(url, clients.data?.items.length)

  const items = clients.data?.items ?? []
  // ASG-1: GAD or clients.assign; the API checks it again (PERM-4)
  const canAssign = hasRole(me, 'GAD') || hasPermission(me, 'clients.assign')
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set())
  const [assigning, setAssigning] = useState(false)
  const allOnPage = items.length > 0 && items.every((item) => selected.has(item.id))
  const toggleOne = (id: string) =>
    setSelected((current) => {
      const next = new Set(current)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  const setPage = (on: boolean) =>
    setSelected((current) => {
      const next = new Set(current)
      for (const item of items) {
        if (on) next.add(item.id)
        else next.delete(item.id)
      }
      return next
    })
  // Only what the person picked counts as a filter: "my data" and a line's default are the page's own scope
  const filtered = !!(search.input || tier || (canPickAgents && url.get('agents')))
  // CUS-14: "nothing in this list" differs from "the GA has no clients yet"
  const emptyText = signal && !filtered ? t('clients.noSignalMatch') : agents === 'MINE' || (!canPickAgents && me?.user.agentCode && !filtered) ? t('clients.emptyMine') : filtered ? t('clients.noMatch') : t('clients.empty')

  // Decided 07/12/2026 (owner): widths fit what each column holds; every title shows whole.
  // Decided 16/12/2026 (owner, client list layout A): the client and their code, the policies, the
  // money owed, then who looks after them; the gender is on the client's page
  const columns: DataColumns<ClientRow> = fitTitles([
    { key: 'client', title: t('clients.client'), width: 240, fixed: 'left', render: (_value, client) => <ClientCell client={client} /> },
    // Decided 07/12/2026 (owner): the phone in a column of its own (masked unless the viewer looks after the client)
    { key: 'phone', title: t('clients.phone'), width: 170, render: (_value, client) => (client.phone ? <PhoneLine phone={client.phone} name={client.name} label={false} /> : <NotSet />) },
    { key: 'policies', title: t('clients.policiesCol'), width: 140, render: (_value, client) => <PoliciesCell client={client} /> },
    { key: 'tier', title: t('clients.tier'), width: 140, render: (_value, client) => (client.tier ? <TierText tier={client.tier} /> : <NotSet />) },
    {
      key: 'activePolicies',
      title: t('clients.activePolicies'),
      width: 120,
      align: 'right',
      // In force of all; a policy out of force fills the cell red
      ...statusCell<ClientRow>(
        (client) => (client.lapsed ? { tone: 'red', label: t('clients.policiesActive', { active: client.activePolicies, total: client.totalPolicies }), icon: CircleOff, strong: true, end: true } : null),
        (client) => <span className="block text-right tabular-nums">{t('clients.policiesActive', { active: client.activePolicies, total: client.totalPolicies })}</span>,
      ),
    },
    // Decided 16/12/2026 (owner, table layout B): a premium past due in red, due within 7 days in amber
    { key: 'nextDue', title: t('clients.nextDue'), width: 150, className: 'whitespace-nowrap', render: (_value, client) => (client.nextDue ? <DueDay day={client.nextDue} /> : <NotSet />) },
    { key: 'debt', title: t('clients.debtCol'), width: 150, align: 'right', ...figureCell<ClientRow>((client) => client.debtVnd, 'red', { money: true }) },
    {
      key: 'agents',
      title: t('clients.agents'),
      width: 230,
      ellipsis: true,
      // Decided 16/12/2026 (owner, table layout B): a client nobody looks after fills its cell in amber
      ...statusCell<ClientRow>(
        (client) => (client.agents.length === 0 ? { tone: 'amber', label: t('leads.unassigned'), icon: UserX } : null),
        (client) => {
          const names = client.agents.map((agent) => agent.name ?? agent.agentCode).join(', ')
          return <span title={names}>{names}</span>
        },
      ),
    },
    {
      key: 'origin',
      title: t('clients.originCol'),
      width: 148,
      // Decided 16/12/2026 (owner, table layout B): Success is the usual source and stays white; a client added by hand fills violet
      ...statusCell<ClientRow>((client) => (client.manual ? badgeStatus('notable', t('clients.badgeManual')) : badgeStatus('muted', t('clients.badgeSuccess'), { icon: Info }))),
    },
    { key: 'signal', title: t('clients.signalCol'), width: 200, render: (_value, client) => <SignalFlags client={client} /> },
    // Decided 16/12/2026 (owner, client list layout A): the eye and the menu, as on the lead list
    { key: 'actions', title: t('common.actions'), width: CLIENT_ACTIONS_WIDTH, align: 'center', fixed: 'right', render: (_value, client) => <ClientRowActions clientId={client.id} name={client.name} canEdit={client.canEdit} /> },
  ])

  // Decided 16/12/2026 (owner, client list layout A): the way of listing sits at the end of the filters
  const viewToggle = (
    <Segmented
      label={t('contracts.view')}
      value={byClient ? 'clients' : 'contracts'}
      options={[
        {
          value: 'clients',
          label: (
            <>
              <UsersRound aria-hidden size={16} />
              {t('contracts.viewClients')}
            </>
          ),
        },
        {
          value: 'contracts',
          label: (
            <>
              <FileText aria-hidden size={16} />
              {t('contracts.viewContracts')}
            </>
          ),
        },
      ]}
      onValueChange={(next) => {
        setSelected(new Set())
        // The tab stays: it means the same on both lists
        url.set({ view: next === 'contracts' ? 'contracts' : null, page: null, q: null, tier: null, agents: null, agent: null })
      }}
    />
  )

  return (
    <>
      <PageHeader
        title={t('clients.title')}
        action={
          <span className="flex flex-wrap gap-2">
            {/* Decided 27/11/2026: clients and their policies also come in from an Excel file */}
            {canImport(me!) && (
              <LinkButton to="/clients/import" variant="secondary">
                <FileUp size={16} aria-hidden />
                {t('clients.import')}
              </LinkButton>
            )}
            {/* MAN-1: anyone with a client book may add a client */}
            <Button onClick={() => url.set({ create: 1 }, { push: true })}>
              <Plus size={16} aria-hidden />
              {t('clients.add')}
            </Button>
          </span>
        }
      />
      {/* Decided 06/12/2026 and 15/12/2026: whose book; shown only to who has more than their own */}
      {(runs || line) && (
        <Container className="flex flex-none flex-wrap gap-2 pb-3">
          <Segmented
            label={t('clients.scopeLabel')}
            value={mine ? 'mine' : 'all'}
            options={[
              { value: 'mine', label: t('clients.scopeMine') },
              { value: 'all', label: t(line ? 'clients.scopeLine' : 'clients.scopeAll') },
            ]}
            onValueChange={(next) => {
              setSelected(new Set())
              url.set({ scope: next === 'all' ? 'all' : null, page: null, agents: null, agent: null })
            }}
          />
        </Container>
      )}
      {/* SIG-1: the tabs, on both ways of listing (decided 16/12/2026, owner) */}
      <Container className="flex-none">
        <TabBar
          label={t('clients.title')}
          value={signal}
          onValueChange={(key) => url.set({ signal: key || null, page: null })}
          items={(['', ...LIST_SIGNALS] as const).map((key) => ({
            value: key,
            label: (
              <>
                {key ? tDynamic(`clients.tab.${key}`, key) : t('clients.tabAll')}
                <TabCount signal={key} count={counts.data?.[key || 'all'] ?? 0} />
              </>
            ),
          }))}
        />
      </Container>
      {!byClient && <ContractList ownerCode={mine ? (me?.user.agentCode ?? null) : undefined} signal={signal as ListSignal | ''} viewToggle={viewToggle} />}
      {byClient && (
        <>
      {notice && (
        <Container className="flex-none pb-3">
          <NoticeListFilter kind="clients" count={clients.data?.total} onClear={() => url.set({ notice: null, page: null })} />
        </Container>
      )}
      <FilterBand className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
        <FilterField label={t('common.search')} className="sm:w-72 sm:flex-none">
          <SearchInput label={t('common.search')} placeholder={t('clients.searchPlaceholder')} value={search.input} onValueChange={search.onChange} />
        </FilterField>
        {canPickAgents && (
          <FilterField label={t('clients.ownedBy')} className="sm:w-64 sm:flex-none">
            <Select value={agents === 'ALL' ? '' : agents} onChange={(event) => url.set({ agents: event.target.value, page: null })}>
              {/* Decided 29/11/2026: the director and Admin start from every client */}
              <option value="">{t('clients.ownedByAll')}</option>
              {me?.user.agentCode && <option value="MINE">{t('clients.ownedByMe')}</option>}
              {pickerRows(tree.data?.items ?? [])
                .filter((row) => row.agent.agentCode !== me?.user.agentCode)
                .map((row) => (
                  <option key={row.agent.agentCode} value={row.agent.agentCode}>
                    {pickerLabel(row)}
                  </option>
                ))}
            </Select>
          </FilterField>
        )}
        <FilterField label={t('clients.tier')} className="sm:w-40 sm:flex-none">
          <Select value={tier} onChange={(event) => url.set({ tier: event.target.value, page: null })}>
            <option value="">{t('clients.allTiers')}</option>
            {CLIENT_TIERS.map((value) => (
              <option key={value} value={value}>
                {value}
              </option>
            ))}
          </Select>
        </FilterField>
        <ClearFilters active={filtered} onClear={() => url.set({ q: null, tier: null, agents: null, page: null })} />
        <span className="sm:ml-auto">{viewToggle}</span>
      </FilterBand>

      <Card>
        {clients.isPending && <Spinner />}
        {clients.isError && <Alert className="m-4">{errorMessage(clients.error)}</Alert>}
        {clients.data && items.length === 0 && <EmptyState>{emptyText}</EmptyState>}
        {clients.data && items.length > 0 && (
          <>
            <DataTable<ClientRow>
              // Decided 16/12/2026 (owner, table layout B): a client with a lapsed policy is tinted red
              // Decided 16/12/2026 (owner, client list layout A): and one who owes premium
              rowTone={(client) => (client.lapsed || client.debtVnd > 0 ? 'alert' : null)}
              rows={items}
              rowKey="id"
              loading={clients.isPlaceholderData}
              minWidth={columnsWidth(columns, canAssign ? 44 : 0)}
              rowClassName={(client) => (selected.has(client.id) ? 'is-selected' : '')}
              rowSelection={
                canAssign
                  ? {
                      columnWidth: 44,
                      preserveSelectedRowKeys: true,
                      selectedRowKeys: [...selected],
                      getCheckboxProps: (client) => ({ 'aria-label': t('clients.selectOne', { name: client.name }) }),
                      onSelect: (client) => toggleOne(client.id),
                      onSelectAll: () => setPage(!allOnPage),
                    }
                  : undefined
              }
              columns={columns}
            />
            <Pagination page={clients.data.page} pageSize={clients.data.pageSize} total={clients.data.total} onPage={url.setPage} onPageSize={url.setPageSize} />
          </>
        )}
      </Card>

      {/* ASG-6: fixed at the foot of the screen, so it stays in reach after picking the last rows */}
      {canAssign && selected.size > 0 && (
        <div className="sticky bottom-0 z-10 flex-none border-t border-band bg-band-blue">
          <Container className="flex flex-wrap items-center gap-3 py-2">
            <span className="text-caption text-ink-body">{t('clients.selected', { count: selected.size })}</span>
            <Button disabled={selected.size > MAX_ASSIGN} onClick={() => setAssigning(true)}>
              {t('clients.assign')}
            </Button>
            {!allOnPage && (
              <Button variant="ghost" onClick={() => setPage(true)}>
                {t('clients.selectAllOnPage')}
              </Button>
            )}
            <Button variant="ghost" onClick={() => setSelected(new Set())}>
              {t('clients.clearSelection')}
            </Button>
            {selected.size > MAX_ASSIGN && <span className="text-caption text-alert">{t('clients.tooMany')}</span>}
          </Container>
        </div>
      )}
        </>
      )}
      <EditClientDialog />
      <ClientAssignDialog
        clientIds={[...selected]}
        open={assigning}
        onClose={() => setAssigning(false)}
        onDone={() => {
          setAssigning(false)
          setSelected(new Set())
        }}
      />
      <Dialog size="xl" title={t('clients.addTitle')} open={creating} onClose={() => url.set({ create: null })}>
        {creating && <CreateClientForm onClose={() => url.set({ create: null })} onCreated={(id) => navigate(`/clients/${id}`)} />}
      </Dialog>
    </>
  )
}
