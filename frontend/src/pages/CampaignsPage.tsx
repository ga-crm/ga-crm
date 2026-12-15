import { useQuery } from '@tanstack/react-query'
import { Eye, Pencil, Plus } from 'lucide-react'
import { Link, useNavigate } from 'react-router-dom'
import { CampaignForm } from '../components/CampaignForm'
import { DataTable } from '../components/DataTable'
import { Alert, Button, Card, ClearFilters, Dialog, DialogBody, EmptyState, FilterBand, FilterField, IconButton, IconLink, PageHeader, Pagination, SearchInput, Select, Spinner } from '../components/ui'
import { formatVnd, t, tDynamic } from '../i18n'
import { errorMessage } from '../lib/api'
import { campaignStatusTone } from '../lib/campaignLabels'
import { showDate } from '../lib/leadLabels'
import { queries } from '../lib/queries'
import { CAMPAIGN_STATUSES, CAMPAIGN_TYPES } from '../lib/types'
import type { CampaignRow } from '../lib/types'
import { useListSearch } from '../lib/useListSearch'
import { usePrefetchNextPage } from '../lib/usePrefetchNextPage'
import { useLeaveEmptyPage, useUrlState } from '../lib/useUrlState'
import { badgeStatus, statusCell } from '../lib/statusCell'

/** Start and end, or the seminar's day, as far as they are known. */
function datesOf(campaign: CampaignRow): string {
  if (campaign.startDate || campaign.endDate) return `${showDate(campaign.startDate) ?? '…'} – ${showDate(campaign.endDate) ?? '…'}`
  return campaign.eventAt ? (showDate(campaign.eventAt.slice(0, 10)) ?? '-') : '-'
}

/**
 * Decided 10/12/2026 (owner): a row's pencil edits the campaign over the list, without leaving it.
 * The campaign is fetched by the id in the URL, so a reload keeps the dialog open.
 */
function EditCampaignDialog({ id, onClose }: { id: string | null; onClose: () => void }) {
  const campaign = useQuery({ ...queries.campaign(id ?? ''), enabled: !!id })
  const detail = id ? campaign.data : undefined
  return (
    <Dialog size="xl" title={detail ? t('campaigns.editTitle', { name: detail.campaign.name }) : t('campaigns.edit')} open={!!id} onClose={onClose}>
      {detail?.canManage ? (
        <CampaignForm key={detail.campaign.id} campaign={detail.campaign} onClose={onClose} />
      ) : (
        <DialogBody className="pb-4">
          {campaign.isError ? <Alert>{errorMessage(campaign.error)}</Alert> : detail ? <Alert>{t('errors.forbidden')}</Alert> : <Spinner />}
        </DialogBody>
      )}
    </Dialog>
  )
}

/** Section 16.9: campaigns, with leads, won leads and cost per lead (CMP-3). */
export function CampaignsPage() {
  const navigate = useNavigate()
  const url = useUrlState()
  const search = useListSearch(url)
  const type = url.oneOf('type', CAMPAIGN_TYPES)
  const status = url.oneOf('status', CAMPAIGN_STATUSES)
  const creating = url.get('create') === '1'
  const editId = url.get('edit') || null
  const params = { page: url.page, pageSize: url.pageSize, q: search.committed, type: type || undefined, status: status || undefined }
  const campaigns = useQuery(queries.campaigns(params))
  usePrefetchNextPage(queries.campaigns, params, campaigns.data)
  useLeaveEmptyPage(url, campaigns.data?.items.length)
  const items = campaigns.data?.items ?? []
  const canManage = !!campaigns.data?.canManage
  const filtered = !!(search.input || type || status)

  return (
    <>
      <PageHeader
        title={t('campaigns.title')}
        action={
          // CMP-5: campaigns.manage; the API checks it again
          canManage && (
            <Button onClick={() => url.set({ create: 1 }, { push: true })}>
              <Plus size={16} aria-hidden />
              {t('campaigns.add')}
            </Button>
          )
        }
      />
      <FilterBand className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
        <FilterField label={t('common.search')} className="sm:w-64 sm:flex-none">
          <SearchInput label={t('common.search')} placeholder={t('campaigns.searchPlaceholder')} value={search.input} onValueChange={search.onChange} />
        </FilterField>
        <FilterField label={t('campaigns.type')} className="sm:w-48 sm:flex-none">
          <Select value={type} onChange={(event) => url.set({ type: event.target.value, page: null })}>
            <option value="">{t('campaigns.allTypes')}</option>
            {CAMPAIGN_TYPES.map((value) => (
              <option key={value} value={value}>
                {tDynamic(`campaignType.${value}`, value)}
              </option>
            ))}
          </Select>
        </FilterField>
        <FilterField label={t('campaigns.status')} className="sm:w-44 sm:flex-none">
          <Select value={status} onChange={(event) => url.set({ status: event.target.value, page: null })}>
            <option value="">{t('campaigns.allStatuses')}</option>
            {CAMPAIGN_STATUSES.map((value) => (
              <option key={value} value={value}>
                {tDynamic(`campaignStatus.${value}`, value)}
              </option>
            ))}
          </Select>
        </FilterField>
        <ClearFilters active={filtered} onClear={() => url.set({ q: null, type: null, status: null, page: null })} />
      </FilterBand>

      <Card>
        {campaigns.isPending && <Spinner />}
        {campaigns.isError && <Alert className="m-4">{errorMessage(campaigns.error)}</Alert>}
        {campaigns.data && items.length === 0 && <EmptyState>{filtered ? t('campaigns.noMatch') : t('campaigns.empty')}</EmptyState>}
        {campaigns.data && items.length > 0 && (
          <>
            <DataTable<CampaignRow>
              rows={items}
              rowKey="id"
              loading={campaigns.isPlaceholderData}
              minWidth={1252}
              columns={[
                {
                  key: 'name',
                  title: t('campaigns.name'),
                  width: 240,
                  fixed: 'left',
                  render: (_value, campaign) => (
                    <Link to={`/campaigns/${campaign.id}`} title={campaign.name} className="block truncate font-medium text-primary hover:underline">
                      {campaign.name}
                    </Link>
                  ),
                },
                // Decided 29/11/2026: the status in a column of its own, the channel under the type
                {
                  key: 'status',
                  title: t('campaigns.status'),
                  width: 140,
                  ...statusCell<CampaignRow>((campaign) => badgeStatus(campaignStatusTone(campaign.status), tDynamic(`campaignStatus.${campaign.status}`, campaign.status))),
                },
                {
                  key: 'type',
                  title: t('campaigns.type'),
                  width: 150,
                  render: (_value, campaign) => (
                    <>
                      <span className="block truncate">{tDynamic(`campaignType.${campaign.type}`, campaign.type)}</span>
                      {campaign.channel && (
                        <span className="block truncate text-ink-meta" title={campaign.channel}>
                          {campaign.channel}
                        </span>
                      )}
                    </>
                  ),
                },
                { key: 'dates', title: t('campaigns.dates'), width: 190, className: 'whitespace-nowrap text-ink-meta', render: (_value, campaign) => datesOf(campaign) },
                { key: 'budget', title: t('campaigns.budget'), width: 130, align: 'right', className: 'tabular-nums', render: (_value, campaign) => formatVnd(campaign.budgetVnd) },
                { key: 'leads', title: t('campaigns.leads'), width: 100, align: 'right', className: 'tabular-nums', render: (_value, campaign) => campaign.leads },
                { key: 'won', title: t('campaigns.won'), width: 100, align: 'right', className: 'tabular-nums', render: (_value, campaign) => campaign.won },
                { key: 'costPerLead', title: t('campaigns.costPerLead'), width: 130, align: 'right', className: 'tabular-nums', render: (_value, campaign) => formatVnd(campaign.costPerLeadVnd) },
                // Decided 10/12/2026 (owner): open or edit a campaign from its row; editing needs campaigns.manage (CMP-5)
                {
                  key: 'actions',
                  title: t('common.actions'),
                  width: 112,
                  align: 'center',
                  fixed: 'right',
                  render: (_value, campaign) => (
                    <span className="inline-flex items-center gap-1">
                      <IconLink to={`/campaigns/${campaign.id}`} label={t('campaigns.open')}>
                        <Eye className="size-4" aria-hidden />
                      </IconLink>
                      {canManage && (
                        <IconButton label={t('campaigns.edit')} onClick={() => url.set({ edit: campaign.id }, { push: true })}>
                          <Pencil className="size-4" aria-hidden />
                        </IconButton>
                      )}
                    </span>
                  ),
                },
              ]}
            />
            <Pagination page={campaigns.data.page} pageSize={campaigns.data.pageSize} total={campaigns.data.total} onPage={url.setPage} onPageSize={url.setPageSize} />
          </>
        )}
      </Card>
      <Dialog size="xl" title={t('campaigns.addTitle')} open={creating && canManage} onClose={() => url.set({ create: null })}>
        {creating && canManage && <CampaignForm onClose={() => url.set({ create: null })} onSaved={(id) => navigate(`/campaigns/${id}`)} />}
      </Dialog>
      <EditCampaignDialog id={canManage ? editId : null} onClose={() => url.set({ edit: null })} />
    </>
  )
}
