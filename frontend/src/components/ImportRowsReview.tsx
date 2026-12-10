import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { Alert, Button, Card, Checkbox, ConfirmDialog, Dialog, DialogForm, EmptyState, Field, FilterBand, FilterField, Input, Pagination, RowMenu, Select, Spinner, WIDE_FORM_GRID } from './ui'
import { DataTable } from './DataTable'
import type { DataColumns } from './DataTable'
import { t } from '../i18n'
import { api, errorMessage } from '../lib/api'
import { sheetLabel } from '../lib/importLabels'
import { keys, queries } from '../lib/queries'
import { toast } from '../lib/toast'
import type { ImportDetail, ImportRowView, ImportRowsPage } from '../lib/types'
import { useLeaveEmptyPage, useUrlState } from '../lib/useUrlState'

type Columns = ImportRowsPage['columns']

/** Every query of this import: its detail, problems and rows change with each correction. */
const refresh = (client: ReturnType<typeof useQueryClient>) => client.invalidateQueries({ queryKey: keys.imports })

/** Decided 11/12/2026: the reviewer's corrected cells; a masked contact cell keeps what the file had. */
function RowForm({ detail, row, columns, onClose }: { detail: ImportDetail; row: ImportRowView; columns: Columns; onClose: () => void }) {
  const client = useQueryClient()
  const [cells, setCells] = useState<string[]>(row.cells ?? [])
  const save = useMutation({
    mutationFn: () => api.patch<ImportDetail>(`/imports/${detail.id}/rows/${row.id}`, { cells }),
    onSuccess: async () => {
      await refresh(client)
      toast.success(t('toast.importRowEdited', { row: row.rowNo }), t('toast.importRowEditedDetail'))
      onClose()
    },
  })
  const masked = columns.some((column) => column.masked)
  return (
    <DialogForm
      onSubmit={(event) => {
        event.preventDefault()
        save.mutate()
      }}
      onCancel={onClose}
      submitLabel={t('imports.saveRow')}
      pending={save.isPending}
      error={save.isError ? errorMessage(save.error) : undefined}
    >
      {row.problems.length > 0 && (
        <Alert className="mb-3">
          <ul className="list-disc pl-4">
            {row.problems.map((problem, index) => (
              <li key={index}>{problem.column ? `${problem.column}: ${problem.message}` : problem.message}</li>
            ))}
          </ul>
        </Alert>
      )}
      <p className="mb-3 text-caption text-ink-meta">{t(masked ? 'imports.editRowHintMasked' : 'imports.editRowHint')}</p>
      <div className={WIDE_FORM_GRID}>
        {columns.map((column, index) => (
          <Field key={column.field} label={column.header} htmlFor={`row-cell-${index}`}>
            <Input
              id={`row-cell-${index}`}
              value={cells[index] ?? ''}
              disabled={column.masked}
              maxLength={1000}
              placeholder={t('placeholder.importCell')}
              aria-invalid={row.problems.some((problem) => problem.column === column.header && problem.severity === 'error')}
              onChange={(event) => setCells((current) => current.map((cell, at) => (at === index ? event.target.value : cell)))}
            />
          </Field>
        ))}
      </div>
    </DialogForm>
  )
}

/**
 * Decided 11/12/2026 (owner): while a staff file waits for review, the GA director or Admin sees its
 * rows, corrects cells or leaves rows out, and the file is checked again as its uploader.
 */
export function ImportRowsReview({ detail }: { detail: ImportDetail }) {
  const client = useQueryClient()
  const url = useUrlState()
  const sheets = detail.sheets.filter((sheet) => sheet.status === 'READY')
  const sheet = url.oneOf('sheet', sheets.map((item) => item.name)) || sheets[0]?.name || ''
  const problemsOnly = url.get('bad') === '1'
  const rows = useQuery({ ...queries.importRows(detail.id, { sheet, problems: problemsOnly, page: url.page, pageSize: url.pageSize }), enabled: !!sheet })
  useLeaveEmptyPage(url, rows.data?.items.length)
  const editing = rows.data?.items.find((row) => row.id === url.get('editRow'))
  // Kept while the dialog fades out, so its title does not lose the row number first
  const [shownRow, setShownRow] = useState<number | null>(null)
  if (editing && editing.rowNo !== shownRow) setShownRow(editing.rowNo)
  // A destructive confirmation stays out of the URL (ga-crm-ui)
  const [removing, setRemoving] = useState<ImportRowView | null>(null)
  const remove = useMutation({
    mutationFn: (row: ImportRowView) => api.delete<ImportDetail>(`/imports/${detail.id}/rows/${row.id}`),
    onSuccess: async (_result, row) => {
      await refresh(client)
      toast.success(t('toast.importRowRemoved', { row: row.rowNo }), t('toast.importRowRemovedDetail', { user: detail.userName ?? '-' }))
      setRemoving(null)
    },
  })

  const columns: DataColumns<ImportRowView> = [
    { key: 'row', title: t('imports.row'), width: 70, fixed: 'left', className: 'col-first tabular-nums', render: (_value, row) => row.rowNo },
    ...(rows.data?.columns ?? []).map((column, index): DataColumns<ImportRowView>[number] => ({
      key: column.field,
      title: column.header,
      width: 160,
      ellipsis: true,
      render: (_value, row) => {
        const value = row.cells?.[index] ?? ''
        const wrong = row.problems.some((problem) => problem.column === column.header && problem.severity === 'error')
        return (
          <span title={value || undefined} className={wrong ? 'font-medium text-alert' : undefined}>
            {value || '-'}
          </span>
        )
      },
    })),
    {
      key: 'problems',
      title: t('imports.rowProblems'),
      width: 320,
      className: 'whitespace-normal',
      render: (_value, row) =>
        row.problems.length === 0 ? (
          <span className="text-ink-meta">{t('imports.rowOk')}</span>
        ) : (
          <span className={row.read ? 'text-ink-body' : 'text-alert'}>{row.problems.map((problem) => problem.message).join(' ')}</span>
        ),
    },
    {
      key: 'actions',
      title: '',
      width: 130,
      fixed: 'right',
      className: 'col-actions',
      render: (_value, row) => (
        <span className="flex items-center justify-end gap-1">
          <Button variant="ghost" disabled={!row.cells} onClick={() => url.set({ editRow: row.id }, { push: true })}>
            {t('imports.editRow')}
          </Button>
          <RowMenu label={t('common.more')} items={[{ label: t('imports.removeRow'), danger: true, onSelect: () => setRemoving(row) }]} />
        </span>
      ),
    },
  ]

  return (
    <>
      <FilterBand className="flex flex-col gap-3 sm:flex-row sm:items-end">
        {sheets.length > 1 && (
          <FilterField label={t('imports.sheet')} className="sm:w-64 sm:flex-none">
            <Select value={sheet} onChange={(event) => url.set({ sheet: event.target.value, page: null })}>
              {sheets.map((item) => (
                <option key={item.name} value={item.name}>
                  {sheetLabel(item.name)}
                </option>
              ))}
            </Select>
          </FilterField>
        )}
        <label className="flex min-h-11 items-center gap-2 text-link text-ink-body md:min-h-9">
          <Checkbox checked={problemsOnly} onChange={(checked) => url.set({ bad: checked ? '1' : null, page: null })} />
          {t('imports.onlyRowsWithProblems')}
        </label>
      </FilterBand>
      <Card>
        {rows.isPending && <Spinner />}
        {rows.isError && <Alert className="m-4">{errorMessage(rows.error)}</Alert>}
        {rows.data && rows.data.items.length === 0 && <EmptyState>{t(problemsOnly ? 'imports.noRowsWithProblems' : 'imports.noRows')}</EmptyState>}
        {rows.data && rows.data.items.length > 0 && (
          <>
            <DataTable<ImportRowView>
              rows={rows.data.items}
              rowKey="id"
              loading={rows.isPlaceholderData}
              minWidth={70 + rows.data.columns.length * 160 + 320 + 130}
              columns={columns}
            />
            <Pagination page={rows.data.page} pageSize={rows.data.pageSize} total={rows.data.total} onPage={url.setPage} onPageSize={url.setPageSize} />
          </>
        )}
      </Card>
      <Dialog size="xl" title={t('imports.editRowTitle', { row: shownRow ?? '' })} open={!!editing && detail.canEditRows} onClose={() => url.set({ editRow: null })}>
        {editing && rows.data && <RowForm key={editing.id} detail={detail} row={editing} columns={rows.data.columns} onClose={() => url.set({ editRow: null })} />}
      </Dialog>
      <ConfirmDialog
        danger
        message={removing ? t('imports.removeRowConfirm', { row: removing.rowNo, user: detail.userName ?? '-' }) : null}
        pending={remove.isPending}
        error={remove.isError ? errorMessage(remove.error) : undefined}
        onConfirm={() => removing && remove.mutate(removing)}
        onClose={() => {
          setRemoving(null)
          remove.reset()
        }}
      />
    </>
  )
}
