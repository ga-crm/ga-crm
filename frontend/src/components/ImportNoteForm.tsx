import { useMutation } from '@tanstack/react-query'
import { useState } from 'react'
import { DialogForm, Field, Textarea } from './ui'
import { t } from '../i18n'
import { api, errorMessage } from '../lib/api'
import type { ImportDetail } from '../lib/types'

/** Decided 11/12/2026: the note the uploader follows before sending the file again. */
export const IMPORT_NOTE_MAX = 1000

/**
 * Decided 11/12/2026: refusing a file waiting for review, or deleting what a written file put in.
 * Both need a note, which the uploader reads on the import's page.
 */
export function ImportNoteForm({
  detail,
  action,
  hint,
  submitLabel,
  onDone,
  onClose,
}: {
  detail: ImportDetail
  action: 'reject' | 'revert'
  hint: string
  submitLabel: string
  onDone: (result: ImportDetail) => Promise<unknown>
  onClose: () => void
}) {
  const [note, setNote] = useState('')
  const [touched, setTouched] = useState(false)
  const send = useMutation({
    mutationFn: () => api.post<ImportDetail>(`/imports/${detail.id}/${action}`, { note: note.trim() }),
    onSuccess: async (result) => {
      await onDone(result)
      onClose()
    },
  })
  const missing = touched && !note.trim()
  return (
    <DialogForm
      onSubmit={(event) => {
        event.preventDefault()
        setTouched(true)
        if (note.trim()) send.mutate()
      }}
      onCancel={onClose}
      submitLabel={submitLabel}
      danger={action === 'revert'}
      pending={send.isPending}
      error={send.isError ? errorMessage(send.error) : undefined}
    >
      <p className="mb-3 text-caption text-ink-meta">{hint}</p>
      <Field label={t('imports.reviewNote')} htmlFor="import-note" required error={missing ? t('imports.reviewNoteRequired') : undefined}>
        <Textarea
          id="import-note"
          rows={4}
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
