import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Download, Table2 } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { Alert, Badge, Button, Card, Container, Dialog, EmptyState, FilterBand, FilterField, Notice, PageHeader, Pagination, Select, Spinner, LinkButton, TabBar } from '../components/ui'
import { ImportNoteForm } from '../components/ImportNoteForm'
import { ImportRevertForm } from '../components/ImportRevertForm'
import { ImportRowsReview } from '../components/ImportRowsReview'
import { DataTable } from '../components/DataTable'
import type { DataColumns } from '../components/DataTable'
import type { BadgeTone } from '../components/ui'
import { formatDateTime, t, tDynamic } from '../i18n'
import { api, errorMessage } from '../lib/api'
import { keys, queries } from '../lib/queries'
import { importKind, sheetLabel } from '../lib/importLabels'
import { dropStaged, stagedKeyOf } from '../lib/stagedFiles'
import { toast } from '../lib/toast'
import type { ImportDetail, ImportProblem, ImportProgress, ImportSheet } from '../lib/types'
import { useLeaveEmptyPage, useUrlState } from '../lib/useUrlState'
import { badgeStatus, statusCell } from '../lib/statusCell'

const SEVERITIES = ['error', 'warning', 'skipped']
/** Open question I: from this many rows the API writes a file batch by batch (BATCH_THRESHOLD). */
const BATCH_THRESHOLD = 2_000
const BATCH_SIZE = 500
/** Fallback refresh while a batched write runs, for a tab without a live socket. */
const COMMITTING_POLL_MS = 3_000
const pollWhileCommitting = (status?: string) => (status === 'COMMITTING' ? COMMITTING_POLL_MS : false)

/** Open question I: how far a batched write got, then which batches failed. */
function BatchProgress({ status, progress }: { status: string; progress: ImportProgress | null }) {
  if (!progress) return null
  if (status === 'COMMITTING') {
    const percent = progress.total > 0 ? Math.round((progress.done / progress.total) * 100) : 0
    return (
      <div className="space-y-2">
        <p className="text-caption text-ink-body" aria-live="polite">
          {progress.total > 0 ? t('imports.committing', { done: progress.done, total: progress.total }) : t('imports.committingStart')}
        </p>
        <div
          role="progressbar"
          aria-label={t('imports.progressLabel')}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={percent}
          className="h-2 overflow-hidden rounded-sm bg-band"
        >
          <div className="h-full bg-success transition-[width] duration-200 ease-out motion-reduce:transition-none" style={{ width: `${percent}%` }} />
        </div>
      </div>
    )
  }
  if (progress.failedBatches === 0) return null
  return <Alert>{t('imports.batchesFailed', { batches: progress.failedBatches, rows: progress.failedRows })}</Alert>
}


const IMPORT_STATUS_TONES: Record<string, BadgeTone> = {
  PARSING: 'muted',
  VALIDATED: 'warning',
  COMMITTING: 'info',
  COMMITTED: 'success',
  FAILED: 'danger',
  // Decided 11/12/2026
  PENDING_REVIEW: 'warning',
  REJECTED: 'danger',
  REVERTED: 'muted',
}

const SHEET_STATUS_TONES: Record<string, BadgeTone> = {
  READY: 'info',
  BLOCKED: 'danger',
  LATER: 'muted',
  IGNORED: 'muted',
}

function SheetTable({ sheets }: { sheets: ImportSheet[] }) {
  // A sheet that is not read shows its reason across the six figure columns
  const figure = (key: 'found' | 'inserted' | 'updated' | 'skipped' | 'rejected' | 'warnings', title: string, width: number, first = false): DataColumns<ImportSheet>[number] => ({
    key,
    title,
    width,
    onCell: (sheet) => (sheet.status === 'READY' ? { className: key === 'rejected' && sheet.rejected ? 'font-medium text-alert' : '' } : first ? { colSpan: 6, className: 'text-ink-meta' } : { colSpan: 0 }),
    render: (_value, sheet) =>
      sheet.status === 'READY' ? sheet[key] : first ? (sheet.reason ? tDynamic(`imports.reason.${sheet.reason}`, sheet.reason) : tDynamic(`imports.reason.${sheet.status}`, '')) : null,
  })
  return (
    <DataTable<ImportSheet>
      rows={sheets}
      rowKey="name"
      minWidth={760}
      fill={false}
      columns={[
        { key: 'sheet', title: t('imports.sheet'), width: 220, ellipsis: true, className: 'font-medium text-ink', render: (_value, sheet) => <span title={sheetLabel(sheet.name)}>{sheetLabel(sheet.name)}</span> },
        {
          key: 'status',
          title: t('imports.sheetStatus'),
          width: 200,
          ...statusCell<(typeof sheets)[number]>((sheet) => badgeStatus(SHEET_STATUS_TONES[sheet.status], tDynamic(`imports.sheetStatus.${sheet.status}`, sheet.status))),
        },
        figure('found', t('imports.found'), 80, true),
        figure('inserted', t('imports.inserted'), 80),
        figure('updated', t('imports.updated'), 90),
        figure('skipped', t('imports.skipped'), 110),
        figure('rejected', t('imports.rejected'), 100),
        figure('warnings', t('imports.warnings'), 100),
      ]}
    />
  )
}

/** What a finished import says, by what it took in (decided 30/11/2026). */
const DONE_TOASTS = {
  LEADS: 'toast.importLeadsDone',
  AGENTS: 'toast.importAgentsDone',
  CLIENTS: 'toast.importClientsDone',
  PRODUCTS: 'toast.importProductsDone',
  ACTIVITIES: 'toast.importActivitiesDone',
  SUCCESS: 'toast.importDone',
} as const

/** Decided 11/12/2026: where a refused or deleted file is sent again, by what it held. */
const IMPORT_SCREENS = {
  LEADS: '/leads/import',
  AGENTS: '/agents/import',
  CLIENTS: '/clients/import',
  PRODUCTS: '/clients/import',
  ACTIVITIES: '/clients/import',
  SUCCESS: '/clients/import',
} as const

/** Decided 11/12/2026: what the GA director or Admin decided, with the note the uploader follows. */
function ReviewNotice({ detail }: { detail: ImportDetail }) {
  const again = <LinkButton to={IMPORT_SCREENS[importKind(detail)]} variant="secondary">{t('imports.sendAgain')}</LinkButton>
  if (detail.status === 'PENDING_REVIEW')
    return <Notice>{detail.canReview ? t('imports.pendingReviewer', { user: detail.userName ?? '-' }) : t('imports.pendingUploader')}</Notice>
  if (detail.status === 'REJECTED' || detail.status === 'REVERTED') {
    const rejected = detail.status === 'REJECTED'
    return (
      <Alert>
        <p>
          {t(rejected ? 'imports.rejectedBy' : 'imports.revertedBy', {
            user: (rejected ? detail.reviewerName : detail.reverterName) ?? '-',
            at: formatDateTime((rejected ? detail.reviewedAt : detail.revertedAt) ?? detail.createdAt),
          })}
        </p>
        <p className="mt-1 whitespace-pre-line font-medium">{rejected ? detail.reviewNote : detail.revertNote}</p>
        {(detail.canSubmit || detail.canCommit) && <div className="mt-3">{again}</div>}
      </Alert>
    )
  }
  // Decided 11/12/2026: part of a written file was deleted; the rest stays written
  if (detail.status === 'COMMITTED' && detail.revertNote)
    return (
      <Alert>
        <p>{t('imports.revertedPartBy', { user: detail.reverterName ?? '-', at: formatDateTime(detail.revertedAt ?? detail.createdAt) })}</p>
        <p className="mt-1 whitespace-pre-line font-medium">{detail.revertNote}</p>
      </Alert>
    )
  return null
}

function Actions({ detail }: { detail: ImportDetail }) {
  const queryClient = useQueryClient()
  const url = useUrlState()
  const refresh = () =>
    Promise.all([queryClient.invalidateQueries({ queryKey: keys.imports }), queryClient.invalidateQueries({ queryKey: keys.agents }), queryClient.invalidateQueries({ queryKey: keys.leads }), queryClient.invalidateQueries({ queryKey: keys.clients })])
  const written = async (done: ImportDetail) => {
    await refresh()
    if (done.status === 'COMMITTING') {
      toast.info(t('toast.importBatched', { file: detail.fileName }), t('toast.importBatchedDetail'))
      return
    }
    const count = done.sheets.reduce((sum, sheet) => sum + sheet.inserted + sheet.updated, 0)
    const refused = done.sheets.reduce((sum, sheet) => sum + sheet.rejected, 0)
    if (refused > 0) toast.warning(t('toast.importPartial', { written: count, refused }), t('toast.importPartialDetail'))
    else toast.success(t(DONE_TOASTS[importKind(detail)], { written: count }))
  }
  const commit = useMutation({
    mutationFn: () => api.post<ImportDetail>(`/imports/${detail.id}/commit`),
    onSuccess: written,
    onError: (error) => toast.error(t('toast.importCommitFailed'), errorMessage(error)),
  })
  // Decided 11/12/2026: a staff member's lead or client file waits for the GA director or Admin
  const submit = useMutation({
    mutationFn: () => api.post<ImportDetail>(`/imports/${detail.id}/submit`),
    onSuccess: async () => {
      await refresh()
      toast.success(t('toast.importSubmitted', { file: detail.fileName }), t('toast.importSubmittedDetail'))
    },
    onError: (error) => toast.error(t('toast.importSubmitFailed'), errorMessage(error)),
  })
  const approve = useMutation({
    mutationFn: () => api.post<ImportDetail>(`/imports/${detail.id}/approve`),
    onSuccess: written,
    onError: (error) => toast.error(t('toast.importApproveFailed'), errorMessage(error)),
  })
  const cancel = useMutation({
    mutationFn: () => api.post(`/imports/${detail.id}/cancel`),
    onSuccess: async () => {
      await refresh()
      toast.info(t('toast.importCancelled', { file: detail.fileName }))
    },
    onError: (error) => toast.error(t('toast.importCancelFailed'), errorMessage(error)),
  })
  // The reject form survives a reload; the delete confirmation stays out of the URL (ga-crm-ui)
  const [confirmRevert, setConfirmRevert] = useState(false)
  const dialog = confirmRevert ? 'revert' : url.oneOf('dialog', ['reject'])
  const closeDialog = () => (confirmRevert ? setConfirmRevert(false) : url.set({ dialog: null }))
  const busy = commit.isPending || submit.isPending || approve.isPending || cancel.isPending
  const counts = detail.sheets.reduce((sum, sheet) => sum + sheet.inserted + sheet.updated, 0)
  const skipped = detail.sheets.reduce((sum, sheet) => sum + sheet.skipped, 0)
  const open = detail.status === 'PARSING' || detail.status === 'VALIDATED'
  const own = detail.canCommit || detail.canSubmit
  const reviewing = detail.status === 'PENDING_REVIEW' && detail.canReview
  const reverting = detail.status === 'COMMITTED' && detail.canRevert

  return (
    <>
      {open && own && detail.status === 'PARSING' && <Notice>{t('imports.incomplete')}</Notice>}
      {/* Decided 10/12/2026: a file sent again the same day changes nothing, and says why (IMP-26) */}
      {own && detail.status === 'VALIDATED' && counts === 0 && skipped > 0 && importKind(detail) === 'LEADS' && <Notice>{t('imports.allSkippedLeads', { count: skipped })}</Notice>}
      {detail.source === 'GOOGLE_SHEET' && detail.status === 'VALIDATED' && <Notice>{t('imports.fromGoogleSheet')}</Notice>}
      <ReviewNotice detail={detail} />
      {((open && own) || reviewing || reverting) && (
        <div className="flex flex-wrap items-center gap-2">
          {open && detail.status === 'VALIDATED' && detail.canCommit && (
            <Button disabled={busy || counts === 0} onClick={() => commit.mutate()}>
              {counts === 0 ? t('imports.nothingToWrite') : t('imports.commit', { count: counts })}
            </Button>
          )}
          {open && detail.status === 'VALIDATED' && detail.canSubmit && (
            <Button disabled={busy || counts === 0} onClick={() => submit.mutate()}>
              {counts === 0 ? t('imports.nothingToWrite') : t('imports.submit', { count: counts })}
            </Button>
          )}
          {open && own && (
            <Button variant="secondary" disabled={busy} onClick={() => cancel.mutate()}>
              {t('imports.cancel')}
            </Button>
          )}
          {reviewing && (
            <>
              <Button disabled={busy} onClick={() => approve.mutate()}>
                {t('imports.approve', { count: counts })}
              </Button>
              <Button variant="secondary" disabled={busy} onClick={() => url.set({ dialog: 'reject' }, { push: true })}>
                {t('imports.reject')}
              </Button>
            </>
          )}
          {reverting && (
            <Button variant="danger" disabled={busy} onClick={() => setConfirmRevert(true)}>
              {t('imports.revert')}
            </Button>
          )}
        </div>
      )}
      <Dialog title={t('imports.rejectTitle', { file: detail.fileName })} open={dialog === 'reject' && reviewing} onClose={closeDialog}>
        <ImportNoteForm
          detail={detail}
          action="reject"
          hint={t('imports.rejectHint', { user: detail.userName ?? '-' })}
          submitLabel={t('imports.rejectSubmit')}
          onDone={async (result) => {
            await refresh()
            toast.info(t('toast.importRejected', { file: detail.fileName }), t('toast.importRejectedDetail', { user: result.userName ?? '-' }))
          }}
          onClose={closeDialog}
        />
      </Dialog>
      {/* Decided 11/12/2026 (owner): the dialog says what goes before anything is deleted */}
      <Dialog size="lg" title={t('imports.revertTitle', { file: detail.fileName })} open={dialog === 'revert' && reverting} onClose={closeDialog}>
        {dialog === 'revert' && (
          <ImportRevertForm
            detail={detail}
            onDone={async (result, part) => {
              await refresh()
              if (part > 0) toast.success(t('toast.importRevertedPart', { count: part, file: detail.fileName }), t('toast.importRevertedPartDetail', { user: result.userName ?? '-' }))
              else toast.success(t('toast.importReverted', { file: detail.fileName }), t('toast.importRevertedDetail', { user: result.userName ?? '-' }))
            }}
            onClose={closeDialog}
          />
        )}
      </Dialog>
    </>
  )
}

/** IMP-3 steps 4 and 5: the preview, with every problem listed, and the confirmation. */
export function ImportDetailPage() {
  const { id = '' } = useParams()
  const url = useUrlState()
  const { page } = url
  const severity = url.oneOf('severity', SEVERITIES)
  const detail = useQuery({ ...queries.importDetail(id), refetchInterval: (query) => pollWhileCommitting(query.state.data?.status) })
  // Decided 23/12/2026 (owner): a checked file opens on its rows as a spreadsheet, wrong cells marked;
  // the rows are kept until the file is written, refused or cancelled
  const hasSheet = !!detail.data?.hasRows && detail.data.sheets.some((sheet) => sheet.status === 'READY')
  const rowsView = hasSheet && url.get('view') !== 'problems'
  const errors = useQuery({
    ...queries.importErrors(id, { page, pageSize: url.pageSize, severity }),
    // Both views page through the same URL, so only the one shown asks
    enabled: !!detail.data && !rowsView,
    refetchInterval: pollWhileCommitting(detail.data?.status),
  })
  useLeaveEmptyPage(url, rowsView ? undefined : errors.data?.items.length)
  // Decided 06/12/2026: the file this import came from, if this browser keeps it, as a spreadsheet
  // with the refused cells marked; once the import is written, the copy is no longer needed
  const [sheetKey, setSheetKey] = useState<string | null>(null)
  const status = detail.data?.status
  useEffect(() => {
    let live = true
    void stagedKeyOf(id).then((key) => {
      if (!live) return
      if (key && status === 'COMMITTED') void dropStaged(key)
      else setSheetKey(key)
    })
    return () => {
      live = false
    }
  }, [id, status])

  if (detail.isPending) return <Spinner />
  if (detail.isError) {
    return (
      <Container className="py-6">
        <Alert>{errorMessage(detail.error)}</Alert>
      </Container>
    )
  }
  const { data } = detail
  const problems = data.errorsTotal + data.warningsTotal + data.skippedTotal

  return (
    <>
      <PageHeader
        title={data.fileName}
        subtitle={t('imports.summary', {
          scope: tDynamic(`imports.scope.${importKind(data)}`, data.kind),
          date: data.snapshotDate.split('-').reverse().join('/'),
          user: data.userName ?? '-',
          at: formatDateTime(data.createdAt),
        })}
        action={
          <span className="flex flex-wrap items-center gap-3">
            {sheetKey && data.status !== 'COMMITTED' && (
              <LinkButton to={`/clients/import/sheet/${sheetKey}`} variant="secondary">
                <Table2 aria-hidden size={16} />
                {t('imports.openSheet')}
              </LinkButton>
            )}
            <Badge tone={IMPORT_STATUS_TONES[data.status]}>{tDynamic(`imports.status.${data.status}`, data.status)}</Badge>
          </span>
        }
      />
      <Container className="flex-none space-y-3 pb-4">
        <SheetTable sheets={data.sheets} />
        {/* Decided 11/12/2026 (owner): a staff member's lead or client file is sent to the GA director or Admin */}
        {data.status === 'VALIDATED' && <Notice>{data.canSubmit ? t('imports.previewNoticeReview') : data.canCommit ? t('imports.previewNotice') : t('imports.previewNoticeOther', { user: data.userName ?? '-' })}</Notice>}
        {data.status === 'VALIDATED' && data.sheets.reduce((sum, sheet) => sum + sheet.found, 0) >= BATCH_THRESHOLD && (
          <Notice>{t('imports.batchNotice', { threshold: BATCH_THRESHOLD.toLocaleString('vi-VN'), size: BATCH_SIZE })}</Notice>
        )}
        <BatchProgress status={data.status} progress={data.progress} />
        <Actions detail={data} />
      </Container>

      {hasSheet && (
        <Container className="flex-none">
          <TabBar
            label={t('imports.viewRows')}
            value={rowsView ? 'rows' : 'problems'}
            onValueChange={(value) => url.set({ view: value === 'problems' ? 'problems' : null, page: null, severity: null, sheet: null, bad: null })}
            items={[
              { value: 'rows', label: t('imports.viewRows') },
              { value: 'problems', label: t('imports.viewProblems', { count: problems }) },
            ]}
          />
        </Container>
      )}
      {rowsView && <ImportRowsReview detail={data} />}

      {!rowsView && hasSheet && problems === 0 && (
        <Card>
          <EmptyState>{t('imports.fileClean')}</EmptyState>
        </Card>
      )}
      {!rowsView && problems > 0 && (
        <>
          <FilterBand className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <FilterField label={t('imports.severity')} className="sm:w-56 sm:flex-none">
              <Select value={severity} onChange={(event) => url.set({ severity: event.target.value, page: null })}>
                <option value="">{t('imports.allSeverities', { count: problems })}</option>
                <option value="error">{t('imports.onlyErrors', { count: data.errorsTotal })}</option>
                <option value="warning">{t('imports.onlyWarnings', { count: data.warningsTotal })}</option>
                {data.skippedTotal > 0 && <option value="skipped">{t('imports.onlySkipped', { count: data.skippedTotal })}</option>}
              </Select>
            </FilterField>
            <LinkButton href={`/api/v1/imports/${data.id}/report.xlsx`} download variant="secondary">
              <Download aria-hidden size={16} />
              {t('imports.downloadReport')}
            </LinkButton>
          </FilterBand>
          <Card>
            {errors.isPending && <Spinner />}
            {errors.isError && <Alert className="m-4">{errorMessage(errors.error)}</Alert>}
            {errors.data && errors.data.items.length === 0 && <EmptyState>{t('imports.noProblems')}</EmptyState>}
            {errors.data && errors.data.items.length > 0 && (
              <>
                <DataTable<ImportProblem>
                  rows={errors.data.items}
                  rowKey="id"
                  loading={errors.isPlaceholderData}
                  minWidth={900}
                  columns={[
                    { key: 'row', title: t('imports.row'), width: 70, render: (_value, item) => item.row },
                    { key: 'column', title: t('imports.column'), width: 190, ellipsis: true, render: (_value, item) => <span title={item.column ?? undefined}>{item.column ?? '-'}</span> },
                    { key: 'recordKey', title: t('imports.recordKey'), width: 170, ellipsis: true, render: (_value, item) => <span title={item.recordKey ?? undefined}>{item.recordKey ?? '-'}</span> },
                    {
                      key: 'severity',
                      title: t('imports.severity'),
                      width: 112,
                      ...statusCell<ImportProblem>((item) =>
                        badgeStatus(item.severity === 'error' ? 'danger' : item.severity === 'warning' ? 'warning' : 'muted', t(item.severity === 'error' ? 'imports.error' : item.severity === 'warning' ? 'imports.warning' : 'imports.skippedLabel')),
                      ),
                    },
                    { key: 'message', title: t('imports.message'), width: 370, className: 'whitespace-normal', render: (_value, item) => item.messageVi },
                  ]}
                />
                <Pagination page={errors.data.page} pageSize={errors.data.pageSize} total={errors.data.total} onPage={url.setPage} onPageSize={url.setPageSize} />
              </>
            )}
          </Card>
        </>
      )}

      <Container className="flex flex-none flex-wrap gap-x-6 gap-y-2 py-3">
        {data.status === 'COMMITTED' && importKind(data) === 'PRODUCTS' && (
          <Link to="/products" className="text-link text-primary hover:underline">
            {t('imports.openProducts')}
          </Link>
        )}
        <Link to={data.kind === 'LEADS' ? '/leads' : '/imports'} className="text-link text-primary hover:underline">
          {t(data.kind === 'LEADS' ? 'leads.back' : 'imports.backToHistory')}
        </Link>
      </Container>
    </>
  )
}
