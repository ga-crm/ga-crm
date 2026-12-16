import { useMutation } from '@tanstack/react-query'
import { ImagePlus, MessageCircle, Phone, SendHorizontal, Users } from 'lucide-react'
import { useRef, useState, type ClipboardEvent, type DragEvent } from 'react'
import { t } from '../i18n'
import { api, errorMessage } from '../lib/api'
import { NOTE_IMAGE_TYPES } from '../lib/noteImages'
import { toast } from '../lib/toast'
import { useNoteImages } from '../lib/useNoteImages'
import { cn } from '@/lib/utils'
import { NoteImageTray } from './NoteImageTray'
import { Button, FormError, IconButton, Segmented } from './ui'


const CONTACT_CHIPS = [
  {
    type: 'CALL',
    icon: Phone,
    label: 'leads.contactCall',
    save: 'leads.saveCall',
  },
  {
    type: 'ZALO',
    icon: MessageCircle,
    label: 'leads.contactZalo',
    save: 'leads.saveZalo',
  },
  {
    type: 'MEETING',
    icon: Users,
    label: 'leads.contactMeeting',
    save: 'leads.saveMeeting',
  },
] as const

/**
 * NOTE-3: one box, with three chips that turn the note into a contact. `path` is the lead or the
 * client (NOTE-5), which both take `/notes` and `/activities`. Decided 29/11/2026: it reads like a
 * chat box, the chips and the send button inside its frame; Ctrl / ⌘ + Enter sends.
 */
export function NoteComposer({ path, onSaved, notesOnly = false, imagesFor, className }: { path: string; onSaved: () => Promise<unknown>; /** A lead's supporter writes notes; recording a contact stays with whoever works the lead (26/11/2026). */ notesOnly?: boolean; /** Decided 17/12/2026: the lead whose notes take images; a client's notes do not. */ imagesFor?: string; className?: string }) {
  const [text, setText] = useState('')
  const [chip, setChip] = useState<(typeof CONTACT_CHIPS)[number] | null>(null)
  const images = useNoteImages(imagesFor)
  const picker = useRef<HTMLInputElement>(null)
  const add = useMutation({
    mutationFn: () => {
      const imageIds = images.ids.length > 0 ? images.ids : undefined
      return chip ? api.post(`${path}/activities`, { type: chip.type, note: text.trim(), imageIds }) : api.post(`${path}/notes`, { body: text.trim(), imageIds })
    },
    onSuccess: async () => {
      await onSaved()
      toast.success(chip ? t('toast.contactSaved', { type: t(chip.label) }) : t('toast.noteAdded'))
      setText('')
      setChip(null)
      images.clear()
    },
  })
  // An image still on its way, or one that failed and is still in the tray, holds the note back
  const ready = !!text.trim() && !images.busy && !images.failed
  const send = () => {
    if (ready && !add.isPending) add.mutate()
  }
  const filesOf = (list: FileList | null | undefined) => [...(list ?? [])]
  const paste = (event: ClipboardEvent) => {
    const files = filesOf(event.clipboardData.files)
    if (!imagesFor || files.length === 0) return
    event.preventDefault()
    images.add(files)
  }
  const drop = (event: DragEvent) => {
    if (!imagesFor || !event.dataTransfer.types.includes('Files')) return
    event.preventDefault()
    images.add(filesOf(event.dataTransfer.files))
  }
  return (
    <div className={cn('mt-3', className)}>
      <div
        onDragOver={(event) => imagesFor && event.dataTransfer.types.includes('Files') && event.preventDefault()}
        onDrop={drop}
        className="rounded-lg border border-ink/15 bg-canvas transition-colors duration-200 ease-out focus-within:border-primary hover:not-focus-within:border-primary/70 motion-reduce:transition-none"
      >
      <textarea
        data-own-focus
        aria-label={t('leads.notes')}
        rows={2}
        maxLength={4000}
        placeholder={t('leads.notePlaceholder')}
        value={text}
        onChange={(event) => setText(event.target.value)}
        onPaste={paste}
        onKeyDown={(event) => {
          if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
            event.preventDefault()
            send()
          }
        }}
        className="block w-full resize-none bg-transparent px-3 pt-2.5 pb-1 text-link text-ink-body outline-none placeholder:text-ink/25 md:text-caption"
      />
      <NoteImageTray items={images.items} onRemove={images.remove} onRetry={images.retry} />
      <div className="flex flex-wrap items-center gap-2 px-2 pb-2">
        {imagesFor && (
          <>
            <IconButton label={t(images.full ? 'leads.noteImages.full' : 'leads.noteImages.add')} disabled={images.full} onClick={() => picker.current?.click()}>
              <ImagePlus aria-hidden size={18} />
            </IconButton>
            <input
              ref={picker}
              type="file"
              accept={NOTE_IMAGE_TYPES}
              multiple
              hidden
              onChange={(event) => {
                images.add(filesOf(event.target.files))
                event.target.value = ''
              }}
            />
          </>
        )}
        {!notesOnly && (
        <Segmented
          label={t('leads.contactType')}
          value={chip?.type ?? null}
          onValueChange={(type) => setChip(CONTACT_CHIPS.find((item) => item.type === type) ?? null)}
          onClear={() => setChip(null)}
          options={CONTACT_CHIPS.map((item) => ({
            value: item.type,
            label: (
              <>
                <item.icon aria-hidden size={14} />
                {t(item.label)}
              </>
            ),
          }))}
        />
        )}
        <Button className="ml-auto" disabled={!ready || add.isPending} onClick={send}>
          <SendHorizontal aria-hidden size={16} />
          {t(chip ? chip.save : 'leads.addNote')}
        </Button>
      </div>
      </div>
      {/* Decided 17/12/2026 (PDP): no pictures of the customer's papers */}
      {imagesFor && <p className="mt-1.5 text-caption text-ink-meta">{t('leads.noteImages.reminder')}</p>}
      {add.isError && <FormError message={errorMessage(add.error)} />}
    </div>
  )
}
