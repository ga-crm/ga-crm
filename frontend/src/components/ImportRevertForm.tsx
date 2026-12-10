import { keepPreviousData, useMutation, useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { Alert, Button, DialogForm, Field, Spinner, Textarea } from './ui'
import { DataTable } from './DataTable'
import { IMPORT_NOTE_MAX } from './ImportNoteForm'
import { t } from '../i18n'
import { api, errorMessage } from '../lib/api'
import { queries } from '../lib/queries'
import type { ImportCreatedRecord, ImportDetail } from '../lib/types'

const PAGE_SIZE = 10

/** What a set of records takes with it, worded for the warning. */
function lossOf(kind: 'LEADS' | 'CLIENTS', records: number, sums: Partial<Record<'policies' | 'applications' | 'notes' | 'tasks' | 'comments', number>>) {
  const parts =
    kind === 'LEADS'
      ? [t('imports.lossLeads', { count: records }), t('imports.lossNotes', { count: sums.notes ?? 0 }), t('imports.lossTasks', { count: sums.tasks ?? 0 }), t('imports.lossComments', { count: sums.comments ?? 0 })]
      : [
          t('imports.lossClients', { count: records }),
          t('imports.lossPolicies', { count: sums.policies ?? 0 }),
          t('imports.lossApplications', { count: sums.applications ?? 0 }),
          t('imports.lossNotes', { count: sums.notes ?? 0 }),
          t('imports.lossTasks', { count: sums.tasks ?? 0 }),
        ]
  return parts.join(', ')
}

/**
 * Decided 11/12/2026 (owner): deleting what a written file created, all of it or only the leads or
 * clients chosen. Before anything goes, the dialog says how many records go and what goes with them
 * (notes, tasks, policies...), and that it cannot be undone.
 */
export function ImportRevertForm({ detail, onDone, onClose }: { detail: ImportDetail; onDone: (result: ImportDetail, part: number) => Promise<unknown>; onClose: () => void }) {
  const [page, setPage] = useState(1)
  // Kept across pages, so the warning adds up what is chosen everywhere
  const [chosen, setChosen] = useState<Map<string, ImportCreatedRecord>>(new Map())
  const [note, setNote] = useState('')
  const [touched, setTouched] = useState(false)
  const created = useQuery({ ...queries.importCreated(detail.id, { page, pageSize: PAGE_SIZE }), placeholderData: keepPreviousData })
  const send = useMutation({
    mutationFn: () => api.post<ImportDetail>(`/imports/${detail.id}/revert`, { note: note.trim(), ...(chosen.size > 0 && { ids: [...chosen.keys()] }) }),
    onSuccess: async (result) => {
      await onDone(result, chosen.size)
      onClose()
    },
  })
  const data = created.data
  const leads = data?.kind === 'LEADS'
  const toggle = (record: ImportCreatedRecord) =>
    setChosen((current) => {
      const next = new Map(current)
      if (next.has(record.id)) next.delete(record.id)
      else next.set(record.id, record)
      return next
    })
  const sum = (key: 'policies' | 'applications' | 'notes' | 'tasks' | 'comments') => [...chosen.values()].reduce((total, record) => total + (record[key] ?? 0), 0)
  const loss = data
    ? chosen.size > 0
      ? lossOf(data.kind, chosen.size, { policies: sum('policies'), applications: sum('applications'), notes: sum('notes'), tasks: sum('tasks'), comments: sum('comments') })
      : lossOf(data.kind, data.summary.records, data.summary)
    : ''
  const missing = touched && !note.trim()
  const nothing = !!data && data.summary.records === 0 && chosen.size === 0

  return (
    <DialogForm
      onSubmit={(event) => {
        event.preventDefault()
        setTouched(true)
        if (note.trim() && data) send.mutate()
      }}
      onCancel={onClose}
      submitLabel={chosen.size > 0 ? t('imports.revertChosen', { count: chosen.size }) : t('imports.revertSubmit')}
      danger
      pending={send.isPending}
      error={send.isError ? errorMessage(send.error) : created.isError ? errorMessage(created.error) : undefined}
    >
      {!data && created.isPending && <Spinner />}
      {data && (
        <>
          <Alert className="mb-3">
            <p className="font-medium">{t(chosen.size > 0 ? 'imports.revertLossChosen' : 'imports.revertLossAll', { loss })}</p>
            <p className="mt-1">{t(leads ? 'imports.revertKeepsLeads' : 'imports.revertKeepsClients', { user: detail.userName ?? '-' })}</p>
          </Alert>
          {data.total > 0 && (
            <>
              <p className="mb-2 text-caption text-ink-meta">{t('imports.revertPick')}</p>
              <DataTable<ImportCreatedRecord>
                rows={data.items}
                rowKey="id"
                fill={false}
                minWidth={leads ? 640 : 700}
                loading={created.isPlaceholderData}
                rowSelection={{
                  columnWidth: 44,
                  preserveSelectedRowKeys: true,
                  selectedRowKeys: [...chosen.keys()],
                  getCheckboxProps: (record) => ({ 'aria-label': t('imports.revertPickOne', { name: record.name }) }),
                  onSelect: (record) => toggle(record),
                  onSelectAll: (all) =>
                    setChosen((current) => {
                      const next = new Map(current)
                      for (const record of data.items) {
                        if (all) next.set(record.id, record)
                        else next.delete(record.id)
                      }
                      return next
                    }),
                }}
                columns={[
                  { key: 'name', title: t(leads ? 'imports.revertLead' : 'imports.revertClient'), width: 200, ellipsis: true, className: 'font-medium text-ink', render: (_value, record) => <span title={record.name}>{record.name}</span> },
                  { key: 'code', title: t(leads ? 'leads.phone' : 'clients.successCode'), width: 130, className: 'tabular-nums', render: (_value, record) => record.code ?? '-' },
                  ...(leads
                    ? [
                        { key: 'agentCode', title: t('imports.revertAgent'), width: 110, render: (_value: unknown, record: ImportCreatedRecord) => record.agentCode ?? '-' },
                        { key: 'notes', title: t('imports.revertNotes'), width: 80, render: (_value: unknown, record: ImportCreatedRecord) => record.notes },
                        { key: 'tasks', title: t('imports.revertTasks'), width: 80, render: (_value: unknown, record: ImportCreatedRecord) => record.tasks },
                      ]
                    : [
                        { key: 'policies', title: t('imports.revertPolicies'), width: 100, render: (_value: unknown, record: ImportCreatedRecord) => record.policies ?? 0 },
                        { key: 'applications', title: t('imports.revertApplications'), width: 100, render: (_value: unknown, record: ImportCreatedRecord) => record.applications ?? 0 },
                        { key: 'notes', title: t('imports.revertNotes'), width: 80, render: (_value: unknown, record: ImportCreatedRecord) => record.notes },
                      ]),
                ]}
              />
              {data.total > PAGE_SIZE && (
                <div className="mt-2 flex items-center justify-end gap-3 text-caption text-ink-meta tabular-nums">
                  <Button variant="ghost" disabled={page === 1} onClick={() => setPage(page - 1)}>
                    {t('common.prev')}
                  </Button>
                  <span>{t('imports.revertPage', { page, pages: Math.ceil(data.total / PAGE_SIZE) })}</span>
                  <Button variant="ghost" disabled={page * PAGE_SIZE >= data.total} onClick={() => setPage(page + 1)}>
                    {t('common.next')}
                  </Button>
                </div>
              )}
            </>
          )}
          {nothing && <p className="mb-3 text-caption text-ink-meta">{t('imports.revertNothing')}</p>}
        </>
      )}
      <Field label={t('imports.reviewNote')} htmlFor="revert-note" required error={missing ? t('imports.reviewNoteRequired') : undefined}>
        <Textarea
          id="revert-note"
          rows={3}
          maxLength={IMPORT_NOTE_MAX}
          value={note}
          aria-invalid={missing}
          placeholder={t('placeholder.importNote')}
          onChange={(event) => setNote(event.target.value)}
          onBlur={() => setTouched(true)}
        />
      </Field>
    </DialogForm>
  )
}
