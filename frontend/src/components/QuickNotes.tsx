import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { NotebookPen, Pencil, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { cn } from '@/lib/utils'
import { formatDateTime, t } from '../i18n'
import { api, errorMessage } from '../lib/api'
import { keys, queries } from '../lib/queries'
import { toast } from '../lib/toast'
import type { QuickNote } from '../lib/types'
import { FAB_CLASS, fabBottom } from '../lib/floatingButtons'
import { useUrlState } from '../lib/useUrlState'
import { SidePanel } from './SidePanel'
import { Alert, Button, ConfirmDialog, IconButton, Spinner, Textarea } from './ui'

const MAX = 2000

/**
 * Decided 18/12/2026 (owner): "Sổ tay của tôi", quick notes from any screen behind a pen button
 * above the assistant's. Only their writer reads them; they belong to no lead and count in no report.
 * Whether it is open lives in the URL (`?notes=1`); what is typed does not.
 */
export function QuickNotes({ aboveAssistant }: { aboveAssistant: boolean }) {
  const url = useUrlState()
  const open = url.get('notes') === '1'
  const assistantOpen = url.get('ai') !== ''
  return (
    <>
      {/* A smaller, quieter round button over the assistant's, same edge; hidden while either is open */}
      <button
        type="button"
        onClick={() => url.set({ notes: '1' }, { push: true })}
        aria-label={t('notebook.open')}
        title={t('notebook.open')}
        style={{ bottom: fabBottom(0, aboveAssistant) }}
        className={cn(
          FAB_CLASS,
          (open || assistantOpen) && 'pointer-events-none opacity-0',
        )}
      >
        <NotebookPen aria-hidden size={22} />
      </button>
      <SidePanel open={open} onOpenChange={(next) => !next && url.set({ notes: null })} title={t('notebook.title')} description={t('notebook.description')}>
        {open && <Notebook />}
      </SidePanel>
    </>
  )
}

function Notebook() {
  const queryClient = useQueryClient()
  const notes = useQuery(queries.notebook())
  const [draft, setDraft] = useState('')
  const [editing, setEditing] = useState<{ id: string; body: string } | null>(null)
  const [removing, setRemoving] = useState<QuickNote | null>(null)
  const refresh = () => queryClient.invalidateQueries({ queryKey: keys.notebook })
  const add = useMutation({
    mutationFn: () => api.post<{ id: string }>('/notebook', { body: draft.trim() }),
    onSuccess: async () => {
      await refresh()
      setDraft('')
      toast.success(t('toast.quickNoteAdded'))
    },
  })
  const save = useMutation({
    mutationFn: (note: { id: string; body: string }) => api.patch(`/notebook/${note.id}`, { body: note.body.trim() }),
    onSuccess: async () => {
      await refresh()
      setEditing(null)
      toast.success(t('toast.quickNoteEdited'))
    },
  })
  const remove = useMutation({
    mutationFn: (note: QuickNote) => api.delete(`/notebook/${note.id}`),
    onSuccess: async () => {
      await refresh()
      setRemoving(null)
      toast.info(t('toast.quickNoteDeleted'))
    },
  })
  const send = () => {
    if (draft.trim() && !add.isPending) add.mutate()
  }
  const items = notes.data?.items ?? []
  return (
    <div className="flex flex-col">
      {/* Decided 18/12/2026 (owner, phones): the box to write in stays at the top while the notes scroll,
          and its button sits on the line under it, beside the message or the count, with no reserved gap */}
      <div className="sticky top-0 z-10 border-b border-band bg-canvas px-4 pt-3 pb-3">
        <Textarea
          aria-label={t('notebook.new')}
          rows={3}
          maxLength={MAX}
          placeholder={t('placeholder.quickNote')}
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
              event.preventDefault()
              send()
            }
          }}
        />
        <div className="mt-2 flex items-center gap-3">
          <p role={add.isError ? 'alert' : undefined} className={cn('min-w-0 flex-1 text-caption', add.isError ? 'text-alert' : 'text-ink-meta')}>
            {add.isError ? (
              errorMessage(add.error)
            ) : (
              <>
                <span className="tabular-nums">{t('notebook.count', { count: draft.length, max: MAX })}</span>
                <span className="hidden md:inline"> · {t('notebook.shortcut')}</span>
              </>
            )}
          </p>
          <Button className="flex-none" disabled={!draft.trim() || add.isPending} onClick={send}>
            {t('notebook.save')}
          </Button>
        </div>
      </div>
      {notes.isPending && <Spinner />}
      {notes.isError && <Alert className="m-4">{errorMessage(notes.error)}</Alert>}
      {notes.isSuccess && items.length === 0 && (
        <div className="flex flex-col items-center gap-2 px-6 py-10 text-center text-caption text-ink-meta">
          <NotebookPen aria-hidden size={28} className="text-ink-meta" />
          <p>{t('notebook.empty')}</p>
        </div>
      )}
      <ol className="divide-y divide-band">
        {items.map((note) => (
          <li key={note.id} className="px-4 py-3">
            <div className="flex items-center gap-1">
              <p className="min-w-0 flex-1 text-caption text-ink-meta tabular-nums">
                {formatDateTime(note.updatedAt)}
                {note.updatedAt !== note.createdAt && ` · ${t('leads.edited')}`}
              </p>
              {/* Two plain buttons, not a menu: a menu's portal sits outside the drawer, which takes focus back and closes it */}
              <IconButton label={t('notebook.editAction')} tone="neutral" className="flex-none" onClick={() => setEditing({ id: note.id, body: note.body })}>
                <Pencil aria-hidden size={16} />
              </IconButton>
              <IconButton label={t('notebook.deleteAction')} tone="neutral" className="flex-none" onClick={() => setRemoving(note)}>
                <Trash2 aria-hidden size={16} />
              </IconButton>
            </div>
            {editing?.id === note.id ? (
              <div className="mt-1">
                <Textarea aria-label={t('notebook.edit')} rows={3} maxLength={MAX} value={editing.body} onChange={(event) => setEditing({ id: note.id, body: event.target.value })} />
                <div className="mt-2 flex items-center justify-end gap-2">
                  <p role={save.isError ? 'alert' : undefined} className="min-w-0 flex-1 text-caption text-alert">
                    {save.isError ? errorMessage(save.error) : null}
                  </p>
                  <Button variant="secondary" onClick={() => setEditing(null)}>
                    {t('common.cancel')}
                  </Button>
                  <Button disabled={!editing.body.trim() || save.isPending} onClick={() => save.mutate(editing)}>
                    {t('common.save')}
                  </Button>
                </div>
              </div>
            ) : (
              <p className="mt-1 text-caption break-words whitespace-pre-wrap text-ink-body">{note.body}</p>
            )}
          </li>
        ))}
      </ol>
      <ConfirmDialog
        message={removing ? t('notebook.deleteConfirm') : null}
        danger
        pending={remove.isPending}
        error={remove.isError ? errorMessage(remove.error) : undefined}
        onConfirm={() => removing && remove.mutate(removing)}
        onClose={() => setRemoving(null)}
      />
    </div>
  )
}
