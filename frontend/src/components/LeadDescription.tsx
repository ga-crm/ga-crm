import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Pencil } from 'lucide-react'
import { useState } from 'react'
import { t } from '../i18n'
import { api, errorMessage } from '../lib/api'
import { keys } from '../lib/queries'
import { toast } from '../lib/toast'
import { Button, FormError, IconButton, NotSet, Textarea } from './ui'

/** The API's limit on a description (`UpdateLeadDto.description`). */
const MAX = 2000

/**
 * Decided 17/12/2026 (owner): the customer described in a few lines, at the top of the lead's facts.
 * Whoever works the lead changes it in place: the pencil beside the text opens a box right there,
 * with Lưu and Hủy under it; Ctrl/⌘ + Enter saves, Esc backs out. An empty box clears it.
 */
export function LeadDescription({ leadId, name, value, canEdit }: { leadId: string; name: string; value: string | null; canEdit: boolean }) {
  const queryClient = useQueryClient()
  const [draft, setDraft] = useState<string | null>(null)
  const save = useMutation({
    mutationFn: (text: string) => api.patch(`/leads/${leadId}`, { description: text.trim() || null }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: keys.leads })
      toast.success(t('toast.leadDescriptionSaved', { name }))
      setDraft(null)
    },
  })
  const cancel = () => {
    save.reset()
    setDraft(null)
  }

  if (draft === null)
    return (
      <div className="col-span-2 flex min-w-0 items-start gap-2">
        <dt className="sr-only">{t('leads.description')}</dt>
        <dd className="min-w-0 flex-1 pt-1.5 break-words whitespace-pre-line text-ink-body">{value?.trim() ? value : <NotSet />}</dd>
        {canEdit && (
          <IconButton label={t('leads.editDescription')} onClick={() => setDraft(value ?? '')}>
            <Pencil className="size-4" aria-hidden />
          </IconButton>
        )}
      </div>
    )
  return (
    <form
      className="col-span-2 flex min-w-0 flex-col gap-2"
      onSubmit={(event) => {
        event.preventDefault()
        save.mutate(draft)
      }}
    >
      <label htmlFor="lead-description" className="sr-only">
        {t('leads.description')}
      </label>
      <Textarea
        id="lead-description"
        autoFocus
        rows={4}
        maxLength={MAX}
        value={draft}
        placeholder={t('placeholder.leadDescription')}
        aria-invalid={save.isError || undefined}
        onChange={(event) => setDraft(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === 'Escape') {
            event.preventDefault()
            cancel()
          } else if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
            event.preventDefault()
            save.mutate(draft)
          }
        }}
      />
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <FormError message={save.isError ? errorMessage(save.error) : undefined} />
        </div>
        <span className="pt-2 text-caption text-ink-meta tabular-nums">
          {draft.length}/{MAX}
        </span>
        <Button variant="ghost" onClick={cancel} disabled={save.isPending}>
          {t('common.cancel')}
        </Button>
        <Button type="submit" variant="primary" disabled={save.isPending}>
          {t('common.save')}
        </Button>
      </div>
    </form>
  )
}
