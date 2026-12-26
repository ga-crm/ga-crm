import { useMutation, useQueryClient } from '@tanstack/react-query'
import { ImagePlus, Pencil } from 'lucide-react'
import { useRef, useState, type ClipboardEvent, type DragEvent } from 'react'
import { t } from '../i18n'
import { api, errorMessage } from '../lib/api'
import { NOTE_IMAGE_TYPES, noteImageUrl } from '../lib/noteImages'
import { keys } from '../lib/queries'
import { toast } from '../lib/toast'
import type { LeadDetail } from '../lib/types'
import { useNoteImages } from '../lib/useNoteImages'
import { useUrlState } from '../lib/useUrlState'
import { NoteImagePreview } from './NoteImagePreview'
import { NoteImageStrip, NoteImageTray } from './NoteImageTray'
import { Button, FormError, IconButton, NotSet } from './ui'

/** The API's limit on a description (`UpdateLeadDto.description`). */
const MAX = 2000

type SavedImage = LeadDetail['descriptionImages'][number]

/**
 * Decided 17/12/2026 (owner): the customer described in a few lines, at the top of the lead's facts.
 * Whoever works the lead changes it in place: the pencil beside the text opens a box right there,
 * with Lưu and Hủy under it; Ctrl/⌘ + Enter saves, Esc backs out. An empty box clears it. Decided
 * 26/12/2026 (owner): the description holds images too, shown under the text.
 */
export function LeadDescription({ leadId, name, value, images, canEdit }: { leadId: string; name: string; value: string | null; images: SavedImage[]; canEdit: boolean }) {
  const url = useUrlState()
  const [editing, setEditing] = useState(false)
  const text = value?.trim() ? value : null

  if (editing) return <DescriptionForm leadId={leadId} name={name} value={value ?? ''} images={images} onClose={() => setEditing(false)} />
  return (
    <div className="col-span-2 flex min-w-0 items-start gap-2">
      <dt className="sr-only">{t('leads.description')}</dt>
      <dd className="min-w-0 flex-1 pt-1.5 text-ink-body">
        {text ? <p className="break-words whitespace-pre-line">{text}</p> : images.length === 0 && <NotSet />}
        <NoteImageStrip leadId={leadId} images={images} onOpen={(id) => url.set({ image: id }, { push: true })} />
      </dd>
      {canEdit && (
        <IconButton label={t('leads.editDescription')} onClick={() => setEditing(true)}>
          <Pencil className="size-4" aria-hidden />
        </IconButton>
      )}
      {/* The same `image` in the URL as the notes' images; each preview opens only for its own */}
      <NoteImagePreview place="description" leadId={leadId} notes={[{ note: text ?? '', images }]} imageId={url.get('image') || null} onShow={(id) => url.set({ image: id })} onClose={() => url.set({ image: null })} />
    </div>
  )
}

/**
 * The description being changed: one box for the text and its images, which are picked, pasted or
 * dropped in. Images go up at once and join the description on Lưu; one taken off goes on Lưu too,
 * so Hủy leaves everything as it was.
 */
function DescriptionForm({ leadId, name, value, images, onClose }: { leadId: string; name: string; value: string; images: SavedImage[]; onClose: () => void }) {
  const queryClient = useQueryClient()
  const picker = useRef<HTMLInputElement>(null)
  const [draft, setDraft] = useState(value)
  // As they were when the box opened: the refetch after saving must not show the new ones twice
  const [saved] = useState(images)
  const [removed, setRemoved] = useState<string[]>([])
  const kept = saved.filter((image) => !removed.includes(image.id))
  const added = useNoteImages(leadId, { place: 'description', kept: kept.length })
  const save = useMutation({
    mutationFn: () =>
      api.patch(`/leads/${leadId}`, {
        description: draft.trim() || null,
        ...(added.ids.length > 0 && { addImageIds: added.ids }),
        ...(removed.length > 0 && { removeImageIds: removed }),
      }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: keys.leads })
      toast.success(t('toast.leadDescriptionSaved', { name }))
      onClose()
    },
  })
  // An image still on its way, or one that failed and is still in the tray, holds the save back
  const ready = !added.busy && !added.failed && !save.isPending
  const send = () => {
    if (ready) save.mutate()
  }
  const paste = (event: ClipboardEvent) => {
    const files = [...event.clipboardData.files]
    if (files.length === 0) return
    event.preventDefault()
    added.add(files)
  }
  const drop = (event: DragEvent) => {
    if (!event.dataTransfer.types.includes('Files')) return
    event.preventDefault()
    added.add([...event.dataTransfer.files])
  }

  return (
    <form
      className="col-span-2 flex min-w-0 flex-col gap-2"
      onSubmit={(event) => {
        event.preventDefault()
        send()
      }}
    >
      <div
        onDragOver={(event) => event.dataTransfer.types.includes('Files') && event.preventDefault()}
        onDrop={drop}
        className="rounded-lg border border-ink/15 bg-canvas transition-colors duration-200 ease-out focus-within:border-primary hover:not-focus-within:border-primary/70 motion-reduce:transition-none"
      >
        <textarea
          data-own-focus
          autoFocus
          aria-label={t('leads.description')}
          rows={4}
          maxLength={MAX}
          value={draft}
          placeholder={t('placeholder.leadDescription')}
          aria-invalid={save.isError || undefined}
          onChange={(event) => setDraft(event.target.value)}
          onPaste={paste}
          onKeyDown={(event) => {
            if (event.key === 'Escape') {
              event.preventDefault()
              onClose()
            } else if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
              event.preventDefault()
              send()
            }
          }}
          className="block w-full resize-y bg-transparent px-3 pt-2.5 pb-1 text-link text-ink-body outline-none placeholder:text-ink/25 md:text-caption"
        />
        <NoteImageTray
          place="description"
          items={[...kept.map((image) => ({ key: image.id, preview: noteImageUrl(leadId, image.id, true), status: 'done' as const, progress: 1 })), ...added.items]}
          onRemove={(key) => (saved.some((image) => image.id === key) ? setRemoved((list) => [...list, key]) : added.remove(key))}
          onRetry={added.retry}
        />
        <div className="flex items-center gap-2 px-3 pb-3">
          {/* Decided 26/12/2026 (owner): a button that says what it does, not only an icon */}
          <Button variant="dashed" disabled={added.full} onClick={() => picker.current?.click()}>
            <ImagePlus aria-hidden size={16} />
            {t(added.full ? 'leads.descriptionImages.full' : 'leadCare.addImage')}
          </Button>
          <span className="hidden min-w-0 truncate text-caption text-ink-meta sm:inline">{t('leads.descriptionImages.hint')}</span>
          <input
            ref={picker}
            type="file"
            accept={NOTE_IMAGE_TYPES}
            multiple
            hidden
            onChange={(event) => {
              added.add([...(event.target.files ?? [])])
              event.target.value = ''
            }}
          />
          <span className="ml-auto flex-none text-caption text-ink-meta tabular-nums">
            {draft.length}/{MAX}
          </span>
        </div>
      </div>
      {/* Decided 17/12/2026 (PDP): no pictures of the customer's papers */}
      <p className="text-caption text-ink-meta">{t('leads.noteImages.reminder')}</p>
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <FormError message={save.isError ? errorMessage(save.error) : undefined} />
        </div>
        <Button variant="ghost" onClick={onClose} disabled={save.isPending}>
          {t('common.cancel')}
        </Button>
        <Button type="submit" variant="primary" disabled={!ready}>
          {t('common.save')}
        </Button>
      </div>
    </form>
  )
}
