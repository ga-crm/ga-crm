import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { ArrowLeft, ArrowRight, ChevronDown, Pencil, Phone, Plus } from 'lucide-react'
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/shadcn/collapsible'
import { cn } from '@/lib/utils'
import { Link, useParams } from 'react-router-dom'
import { ClientLeadSource, CommentsCard, CoverageCard, NotesCard, SignalsCard } from '../components/ClientCare'
import { ClientCareRecords } from '../components/ClientCareRecords'
import { DataTable } from '../components/DataTable'
import { FamilyTab } from '../components/ClientFamily'
import { ClientHistory } from '../components/ClientHistory'
import { ClientProgrammes } from '../components/ClientProgrammes'
import { EditClientForm, PolicyForm } from '../components/ClientForms'
import { PolicyDetail } from '../components/PolicyDetail'
import { TierBadge } from '../components/TierBadge'
import { VerifiedMark } from '../components/VerifiedMark'
import { Fact, PolicyBadges } from '../components/PolicyParts'
import { FACT_GRID } from '../lib/factGrid'
import { money, policySumAssured, yesNo } from '../lib/clientLabels'
import { Alert, Button, ConfirmDialog, Container, Dialog, EmptyState, LinkButton, Notice, Panel, PhoneLine, RowMenu, Spinner, TabBar } from '../components/ui'
import { ClientStatusTiles } from '../components/ClientStatusTiles'
import { DetailPanel, Fact as InfoFact, FactGroup, LongFact } from '../components/DetailParts'
import { ClientRemoval } from '../components/ClientRemoval'
import { useMe } from '../auth/useMe'
import { runsGa } from '../auth/access'
import { formatDateTime, formatVnd, t } from '../i18n'
import { ApiError, api, errorMessage } from '../lib/api'
import { showDate } from '../lib/leadLabels'
import { keys, queries } from '../lib/queries'
import { toast } from '../lib/toast'
import { useSelectedTabInView } from '../lib/useSelectedTabInView'
import { useUrlState } from '../lib/useUrlState'
import { CONTACT_HIDDEN } from '../lib/validation'
import type { ClientDetail, ClientPolicy } from '../lib/types'
import { NotFoundPage } from './ForbiddenPage'
import { fitColumn } from '../lib/columnWidth'
import { applicationStatus, statusCell } from '../lib/statusCell'

/** The facts "Thông tin cơ bản" counts as complete, with how each is named in the tooltip. */
/** Decided 29/11/2026: every basic fact is filled (hasBasicFacts in the API), so the name gets a check. */
const hasBasicFacts = (client: ClientDetail['client']) =>
  !!client.phone && !!(client.dob || client.birthDayMonth) && !!client.gender && !!client.maritalStatus && !!client.tier && client.agents.length > 0

/**
 * CUS-15, reshaped 26/11/2026; decided 16/12/2026 (owner, client page layout A): the client in short,
 * in folding groups as on the lead page. What Success adds (its policy counts, eKYC, the ID-card flag,
 * loyalty points) shows only when there is a value.
 */
function ClientInfo({ detail }: { detail: ClientDetail }) {
  const { client } = detail
  const active = detail.policies.filter((policy) => policy.active).length
  const ekyc = [yesNo(client.ekycRegistered), client.ekycRegisteredAt && formatDateTime(client.ekycRegisteredAt)].filter(Boolean).join(' · ')
  return (
    <DetailPanel title={t('clients.info')}>
      {client.manual && <p className="border-b border-band px-4 py-2 text-caption text-ink-meta sm:px-5">{t('clients.manualNote')}</p>}
      {/* Decided 03/12/2026: contact data, masked unless the viewer looks after the client */}
      <FactGroup title={t('clients.infoContact')}>
        <InfoFact label={t('clients.phone')} value={client.phone && <span className="tabular-nums">{client.phone}</span>} />
        <InfoFact label={t('clients.homePhone')} value={client.homePhone} />
        <InfoFact wide label={t('clients.email')} value={client.email} />
        <InfoFact wide label={t('clients.address')} value={client.address} />
        <InfoFact label={t('clients.province')} value={client.province} />
      </FactGroup>
      <FactGroup title={t('clients.infoPersonal')}>
        {/* Decided 03/12/2026: the client file's "Mã Khách Hàng" */}
        <InfoFact label={t('clients.successCode')} value={client.successCode && <span className="tabular-nums">{client.successCode}</span>} />
        <InfoFact label={t('clients.tier')} value={client.tier && <TierBadge tier={client.tier} />} />
        <InfoFact label={t('clients.dobAndBand')} value={showDate(client.dob) ?? client.birthDayMonth} />
        <InfoFact label={t('clients.gender')} value={client.gender} />
        <InfoFact label={t('clients.marital')} value={client.maritalStatus} />
        <InfoFact wide label={t('clients.agents')} value={client.agents.map((agent) => `${agent.name ?? agent.agentCode} (${agent.agentCode})`).join(', ') || null} />
      </FactGroup>
      <FactGroup title={t('clients.infoSuccess')}>
        <InfoFact label={t('clients.policyCount')} value={detail.policies.length > 0 ? t('clients.policyCountValue', { active, total: detail.policies.length }) : null} />
        {(client.activePolicies !== null || client.lapsedPolicies !== null) && (
          <InfoFact label={t('clients.successPolicies')} value={t('clients.successPoliciesValue', { active: client.activePolicies ?? 0, lapsed: client.lapsedPolicies ?? 0 })} />
        )}
        {ekyc && <InfoFact label={t('clients.ekyc')} value={ekyc} />}
        {client.usesDconnect !== null && <InfoFact label={t('clients.dconnect')} value={[yesNo(client.usesDconnect), client.dconnectLastLoginAt && formatDateTime(client.dconnectLastLoginAt)].filter(Boolean).join(' · ')} />}
        {/* PDP-1: only whether it was updated; the number is never stored */}
        {client.idUpdated !== null && <InfoFact label={t('clients.idUpdated')} value={yesNo(client.idUpdated)} />}
        {client.loyaltyPoints !== null && <InfoFact label={t('clients.loyalty')} value={client.loyaltyPoints} />}
      </FactGroup>
      {client.careInfo && (
        <FactGroup title={t('clients.careInfo')}>
          {/* Decided 06/12/2026: like the phone, only the client's own agent reads the care note */}
          {client.careInfo === CONTACT_HIDDEN ? (
            <div className="col-span-2 text-ink-meta">{t('clients.contactHidden')}</div>
          ) : (
            <LongFact label={t('clients.careInfo')} value={client.careInfo} />
          )}
        </FactGroup>
      )}
    </DetailPanel>
  )
}

/** CUS-15: one policy, in short; the policy page has every field (decided 25/11/2026). */
function PolicyCard({ policy, defaultOpen, onOpen, onEdit, onDelete }: { policy: ClientPolicy; /** Decided 29/11/2026: the details fold away, open when the client has one policy. */ defaultOpen: boolean; onOpen: () => void; onEdit?: () => void; onDelete?: () => void }) {
  const [open, setOpen] = useState(defaultOpen)
  return (
    <Collapsible asChild open={open} onOpenChange={setOpen}>
    <Panel as="article" className="p-0 sm:p-0">
      <header className="flex items-start gap-2 px-4 py-3 sm:px-5">
        <span className="flex min-w-0 flex-1 items-start gap-2">
        <CollapsibleTrigger asChild>
          <button type="button" aria-label={t(open ? 'clients.policyHide' : 'clients.policyShow', { no: policy.policyNo })} className="-ml-1 flex size-8 flex-none cursor-pointer items-center justify-center rounded-md text-ink-meta transition-colors hover:bg-chrome hover:text-ink">
            <ChevronDown aria-hidden size={18} className={cn('transition-transform duration-200 ease-out motion-reduce:transition-none', !open && '-rotate-90')} />
          </button>
        </CollapsibleTrigger>
        <span className="min-w-0 flex-1">
          <span className="flex min-h-8 flex-wrap items-center gap-2">
            <h3 className="text-subhead tabular-nums">
              <button type="button" className="cursor-pointer text-primary hover:underline" onClick={onOpen}>
                {t('clients.policyNo', { no: policy.policyNo })}
              </button>
            </h3>
            <PolicyBadges policy={policy} />
          </span>
          {/* Folded, the line under the number still says what is due */}
          {!open && policy.premiumDueDate && (
            <span className="mt-0.5 block text-caption text-ink-meta tabular-nums">{t('clients.policyDueShort', { date: showDate(policy.premiumDueDate) ?? '' })}</span>
          )}
        </span>
        </span>
        {(onEdit || onDelete) && (
          <span className="flex flex-none items-center gap-1">
            {onEdit && (
              <Button variant="ghost" onClick={onEdit}>
                {t('clients.editPolicy')}
              </Button>
            )}
            {/* POL-7: only while the policy can still be deleted */}
            {onDelete && <RowMenu label={t('common.more')} items={[{ label: t('clients.deletePolicy'), danger: true, onSelect: onDelete }]} />}
          </span>
        )}
      </header>
      <CollapsibleContent className="border-t border-band px-4 pt-2 pb-4 sm:px-5">
      <dl className={FACT_GRID.twoWide}>
        <Fact narrow label={t('clients.holder')} value={policy.holderName} />
        <Fact narrow label={t('clients.insured')} value={policy.insuredName} />
        <Fact narrow label={t('clients.sumAssuredPolicy')} value={money(policySumAssured(policy))} />
        <Fact narrow label={t('clients.effective')} value={showDate(policy.effectiveDate)} />
        <Fact narrow label={t('clients.frequency')} value={policy.premiumFrequency} />
        <Fact narrow label={t('clients.premium')} value={money(policy.basePremiumVnd)} />
        <Fact narrow label={t('clients.dueDate')} value={showDate(policy.premiumDueDate)} />
        <Fact narrow label={t('clients.products')} value={policy.products.length > 0 ? t('clients.productCount', { count: policy.products.length, active: policy.products.filter((product) => product.active).length }) : null} />
      </dl>
      <button type="button" className="mt-3 inline-flex cursor-pointer items-center gap-1 text-caption text-primary hover:underline" onClick={onOpen}>
        {t('clients.viewPolicy')}
        <ArrowRight size={14} aria-hidden />
      </button>
      </CollapsibleContent>
    </Panel>
    </Collapsible>
  )
}

/** CUS-13 */
function Applications({ detail }: { detail: ClientDetail }) {
  if (detail.applications.length === 0) return null
  return (
    <section>
      <h2 className="mb-2 text-subhead text-ink">{t('clients.applications', { count: detail.applications.length })}</h2>
      <DataTable<ClientDetail['applications'][number]>
        rows={detail.applications}
        rowKey="applicationNo"
        minWidth={1000}
        fill={false}
        columns={[
          { key: 'applicationNo', title: t('clients.applicationNo'), width: 130, className: 'tabular-nums', render: (_value, application) => application.applicationNo },
          // Decided 15/12/2026 (owner): an agent's name whole, on one line
          { key: 'agent', title: t('clients.agent'), width: fitColumn(detail.applications.map((application) => `${application.agentName ?? application.agentCode} (${application.agentCode})`), { min: 140 }), className: 'whitespace-nowrap', render: (_value, application) => `${application.agentName ?? application.agentCode} (${application.agentCode})` },
          {
            key: 'product',
            title: t('clients.applicationProduct'),
            width: 220,
            ellipsis: true,
            render: (_value, application) => <span title={application.productName ?? application.productCode ?? undefined}>{application.productName ?? application.productCode ?? '-'}</span>,
          },
          { key: 'created', title: t('clients.created'), width: 120, render: (_value, application) => showDate(application.createdDate) },
          { key: 'issued', title: t('clients.issued'), width: 120, render: (_value, application) => showDate(application.issuedDate) ?? '-' },
          // Decided 16/12/2026 (owner, table layout B): issued green, refused or cancelled red, in progress blue
          { key: 'status', title: t('clients.applicationStatus'), width: 200, ...statusCell<ClientDetail['applications'][number]>((application) => applicationStatus(application.status)) },
          { key: 'ape', title: t('clients.ape'), width: 140, align: 'right', className: 'tabular-nums', render: (_value, application) => formatVnd(application.apeVnd) },
        ]}
      />
    </section>
  )
}

// Decided 26/11/2026: care sits in a tab of its own, next to the client's information
const TABS = ['main', 'care', 'policies', 'family', 'history', 'lead'] as const

/** Section 16.7 + CUS-15: "Khách hàng & hợp đồng" and "Gia đình". */
export function ClientDetailPage() {
  const { clientId = '' } = useParams()
  const url = useUrlState()
  const client = useQuery(queries.client(clientId))
  const { data: me } = useMe()
  const queryClient = useQueryClient()
  // A confirmation for a destructive action stays out of the URL
  const [deleting, setDeleting] = useState<ClientPolicy | null>(null)
  const removePolicy = useMutation({
    mutationFn: (policy: ClientPolicy) => api.delete(`/clients/${clientId}/policies/${policy.policyNo}`),
    onSuccess: async (_, policy) => {
      setDeleting(null)
      toast.success(t('toast.policyDeleted', { no: policy.policyNo }))
      await queryClient.invalidateQueries({ queryKey: keys.clients })
    },
  })
  const editing = url.get('edit') === '1'
  const policyKey = url.get('policy')
  const tab = url.oneOf('tab', ['care', 'policies', 'family', 'history', 'lead']) || 'main'
  // The policy open in the "Hợp đồng" tab, by its number
  const openNo = tab === 'policies' ? url.get('no') : null
  useSelectedTabInView(tab, !!client.data)
  // A comment notice links to `?tab=comments` (decided 15/12/2026): open the main tab, where the
  // comments sit (10/12/2026), and bring them into view (after the tab bar's own scroll, as on the lead page)
  // Decided 16/12/2026 (owner, client list layout A): a list row's "Ghi chú / liên hệ" links to
  // `?tab=notes`, the notes beside the comments
  const jumpTo = url.get('tab') === 'comments' ? 'client-comments' : url.get('tab') === 'notes' ? 'client-notes' : null
  useEffect(() => {
    if (jumpTo && client.data) document.getElementById(jumpTo)?.scrollIntoView({ block: 'start' })
  }, [jumpTo, client.data])

  if (client.isPending) return <Spinner />
  // An id that is not a uuid (an old link by client code) is a 400: as missing as a 404
  if (client.error instanceof ApiError && (client.error.status === 404 || client.error.status === 400)) return <NotFoundPage />
  if (client.isError) return <Alert className="m-4">{errorMessage(client.error)}</Alert>
  const detail = client.data
  const editedPolicy = policyKey && policyKey !== 'new' ? detail.policies.find((policy) => policy.policyNo === policyKey) : undefined
  const policyOpen = detail.canEdit && (policyKey === 'new' || !!editedPolicy)
  const openPolicy = openNo ? detail.policies.find((policy) => policy.policyNo === openNo) : undefined
  const editPolicy = (policy: ClientPolicy) => (detail.canEdit ? () => url.set({ policy: policy.policyNo }, { push: true }) : undefined)
  // A phone that is shown whole can be called
  const canCall = !!detail.client.phone && !detail.client.phone.includes('*')
  const agentLine = detail.client.agents.map((agent) => `${agent.name ?? agent.agentCode} (${agent.agentCode})`).join(', ')

  return (
    <Container className="min-h-0 flex-1 overflow-y-auto pb-8">
      <Link to="/clients" className="mt-2 inline-flex items-center gap-1 text-caption text-primary hover:underline">
        <ArrowLeft size={14} aria-hidden />
        {t('clients.back')}
      </Link>
      {/* Decided 29/11/2026: the tier on the name's line, and a check when the basic facts are all there.
          Decided 16/12/2026 (owner, client page layout A): who the client is and what to do, then their
          state in tiles, as on the lead page */}
      <header className="mt-2 flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
        <div className="min-w-0">
          <h1 className="flex flex-wrap items-center gap-2 text-page-title text-ink">
            {detail.client.name}
            {hasBasicFacts(detail.client) && <VerifiedMark />}
            {detail.client.tier && <TierBadge tier={detail.client.tier} />}
          </h1>
          <div className="mt-1 flex flex-wrap items-center gap-x-1 text-caption text-ink-meta">
            {detail.client.successCode && <span className="tabular-nums">{t('clients.codeShort', { code: detail.client.successCode })} ·</span>}
            <PhoneLine phone={detail.client.phone} name={detail.client.name} label={false} />
            {agentLine && <span>· {agentLine}</span>}
          </div>
        </div>
        {(canCall || detail.canEdit || runsGa(me)) && (
          <span className="flex flex-wrap items-center gap-2">
            {/* Decided 16/12/2026 (owner): call the client from the phone this browser runs on */}
            {canCall && (
              <LinkButton href={`tel:${detail.client.phone}`}>
                <Phone aria-hidden className="size-4" />
                {t('leads.call')}
              </LinkButton>
            )}
            {detail.canEdit && (
              <>
                <Button variant="secondary" onClick={() => url.set({ edit: 1 }, { push: true })}>
                  <Pencil aria-hidden className="size-4" />
                  {t('clients.edit')}
                </Button>
                <Button variant="secondary" onClick={() => url.set({ policy: 'new' }, { push: true })}>
                  <Plus aria-hidden className="size-4" />
                  {t('clients.addPolicy')}
                </Button>
              </>
            )}
            {runsGa(me) && <ClientRemoval clientId={detail.client.id} name={detail.client.name} />}
          </span>
        )}
      </header>
      <div className="mt-3 mb-4">
        <ClientStatusTiles
          detail={detail}
          onPolicies={() => url.set({ tab: 'policies', no: null }, { push: true })}
          onPolicy={(no) => url.set({ tab: 'policies', no }, { push: true })}
          onCare={() => url.set({ tab: 'care', no: null }, { push: true })}
        />
      </div>
      {/* Section 16: "Lead nguồn" only when the client came from a lead (LEAD-34) */}
      <TabBar
        label={detail.client.name}
        value={tab}
        onValueChange={(key) => url.set({ tab: key === 'main' ? null : key, no: null })}
        items={TABS.filter((key) => key !== 'lead' || detail.linkedLead).map((key) => ({
          value: key,
          label: key === 'main' ? t('clients.tabMain') : key === 'care' ? t('care.title') : key === 'policies' ? t('clients.policies', { count: detail.policies.length }) : key === 'family' ? t('clients.tabFamily', { count: detail.family.length }) : key === 'lead' ? t('clients.tabLead') : t('clients.tabHistory'),
        }))}
      />
      {tab === 'lead' && detail.linkedLead ? (
        <ClientLeadSource detail={detail} />
      ) : tab === 'history' ? (
        <ClientHistory detail={detail} />
      ) : tab === 'care' ? (
        // "Thông tin chăm sóc": what the GA recorded, beside the signals and notes
        <div className="space-y-4">
          {!detail.canEdit && <Notice>{t('clients.readOnly')}</Notice>}
          <p className="text-caption text-ink-meta">{t('care.help')}</p>
          <div className="grid gap-6 lg:grid-cols-2">
            <div className="min-w-0 space-y-6">
              <ClientCareRecords detail={detail} />
            </div>
            <div className="min-w-0 space-y-6">
              <SignalsCard detail={detail} />
            </div>
          </div>
        </div>
      ) : tab === 'policies' ? (
        openPolicy ? (
          <div>
            <PolicyDetail
              clientId={detail.client.id}
              policy={openPolicy}
              onBack={() => url.set({ no: null }, { push: true })}
              onEdit={editPolicy(openPolicy)}
              onDelete={openPolicy.canDelete ? () => setDeleting(openPolicy) : undefined}
            />
          </div>
        ) : (
          <>
            <section className="space-y-4">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-subhead text-ink">{t('clients.policies', { count: detail.policies.length })}</h2>
                {detail.canEdit && (
                  <Button variant="secondary" onClick={() => url.set({ policy: 'new' }, { push: true })}>
                    {t('clients.addPolicy')}
                  </Button>
                )}
              </div>
              {detail.policies.length === 0 ? (
                <EmptyState>{t('clients.noPolicies')}</EmptyState>
              ) : (
                detail.policies.map((policy) => (
                  <PolicyCard
                    key={policy.policyNo}
                    policy={policy}
                    defaultOpen={detail.policies.length === 1}
                    onOpen={() => url.set({ no: policy.policyNo }, { push: true })}
                    onEdit={editPolicy(policy)}
                    onDelete={policy.canDelete ? () => setDeleting(policy) : undefined}
                  />
                ))
              )}
            </section>
            <div className="mt-6">
              <Applications detail={detail} />
            </div>
          </>
        )
      ) : tab === 'family' ? (
        <FamilyTab detail={detail} />
      ) : (
        // Decided 26/11/2026: the client in short, then their programmes. Decided 10/12/2026 (owner):
        // the comments sit here, not on the care tab. Decided 16/12/2026 (owner, client page layout A):
        // the details on the left, the comments and the notes beside them, the products below
        <div className="@container space-y-6">
          {!detail.canEdit && <Notice>{t('clients.readOnly')}</Notice>}
          <div className="grid gap-6 @3xl:grid-cols-2">
            <div className="min-w-0">
              <ClientInfo detail={detail} />
            </div>
            <div className="min-w-0 space-y-6">
              <CommentsCard detail={detail} />
              <NotesCard detail={detail} />
            </div>
          </div>
          <ClientProgrammes detail={detail} onOpenPolicy={(policyNo) => url.set({ tab: 'policies', no: policyNo }, { push: true })} />
          <CoverageCard detail={detail} />
        </div>
      )}
      <Dialog size="xl" title={t('clients.editTitle', { name: detail.client.name })} open={editing && detail.canEdit} onClose={() => url.set({ edit: null })}>
        {editing && detail.canEdit && <EditClientForm detail={detail} onClose={() => url.set({ edit: null })} />}
      </Dialog>
      <Dialog size="xl" title={editedPolicy ? t('clients.editPolicyTitle', { no: editedPolicy.policyNo }) : t('clients.addPolicyTitle')} open={policyOpen} onClose={() => url.set({ policy: null })}>
        {policyOpen && <PolicyForm key={policyKey} clientId={detail.client.id} policy={editedPolicy} onClose={() => url.set({ policy: null })} />}
      </Dialog>
      <ConfirmDialog
        message={deleting ? t('clients.deletePolicyConfirm', { no: deleting.policyNo }) : null}
        danger
        pending={removePolicy.isPending}
        error={removePolicy.isError ? errorMessage(removePolicy.error) : undefined}
        onConfirm={() => deleting && removePolicy.mutate(deleting)}
        onClose={() => {
          setDeleting(null)
          removePolicy.reset()
        }}
      />
    </Container>
  )
}
