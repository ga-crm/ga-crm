import { ImagePlus } from 'lucide-react'
import { useRef, type ClipboardEvent, type DragEvent, type KeyboardEvent, type Ref } from 'react'
import { t } from '../i18n'
import { type ImagePlace, NOTE_IMAGE_TYPES, TEXT_MAX } from '../lib/noteImages'
import type { NoteImageItem } from '../lib/useNoteImages'
import { NoteImageTray } from './NoteImageTray'
import { Button } from './ui'

/** What the box says for the customer's description and for a note. */
const TEXTS = {
  description: { label: 'leads.description', placeholder: 'placeholder.leadDescription', full: 'leads.descriptionImages.full' },
  note: { label: 'leads.initialNote', placeholder: 'leads.notePlaceholder', full: 'leads.noteImages.full' },
} as const

interface Images {
  items: NoteImageItem[]
  full: boolean
  add: (files: File[]) => void
  remove: (key: string) => void
  retry: (key: string) => void
}

/**
 * One box for a text and its images, which are picked, pasted or dropped in: the customer's
 * description (decided 26/12/2026, owner) on the lead's page and, since 30/12/2026, on the form that
 * adds a lead, whose first note is written in one too (`place`).
 */
export function ImageTextBox({ ref, place = 'description', reminder = true, id, value, onChange, images, rows = 4, autoFocus, invalid, disabled, onKeyDown }: { /** The text field, for the form to go to when it is wrong. */ ref?: Ref<HTMLTextAreaElement>; place?: ImagePlace; /** The PDP line under the box; off when a box right above says it. */ reminder?: boolean; id?: string; value: string; onChange: (value: string) => void; images: Images; rows?: number; autoFocus?: boolean; invalid?: boolean; disabled?: boolean; onKeyDown?: (event: KeyboardEvent) => void }) {
  const picker = useRef<HTMLInputElement>(null)
  const texts = TEXTS[place]
  const max = TEXT_MAX[place]
  const paste = (event: ClipboardEvent) => {
    const files = [...event.clipboardData.files]
    if (files.length === 0) return
    event.preventDefault()
    images.add(files)
  }
  const drop = (event: DragEvent) => {
    if (!event.dataTransfer.types.includes('Files')) return
    event.preventDefault()
    if (!disabled) images.add([...event.dataTransfer.files])
  }
  return (
    <>
      <div
        onDragOver={(event) => event.dataTransfer.types.includes('Files') && event.preventDefault()}
        onDrop={drop}
        className="rounded-lg border border-ink/15 bg-canvas transition-colors duration-200 ease-out focus-within:border-primary hover:not-focus-within:border-primary/70 motion-reduce:transition-none"
      >
        <textarea
          ref={ref}
          id={id}
          data-own-focus
          autoFocus={autoFocus}
          aria-label={t(texts.label)}
          rows={rows}
          maxLength={max}
          value={value}
          disabled={disabled}
          placeholder={t(texts.placeholder)}
          aria-invalid={invalid || undefined}
          onChange={(event) => onChange(event.target.value)}
          onPaste={paste}
          onKeyDown={onKeyDown}
          className="block w-full resize-y bg-transparent px-3 pt-2.5 pb-1 text-link text-ink-body outline-none placeholder:text-ink/25 md:text-caption"
        />
        <NoteImageTray place={place} items={images.items} onRemove={images.remove} onRetry={images.retry} />
        <div className="flex items-center gap-2 px-3 pb-3">
          {/* Decided 26/12/2026 (owner): a button that says what it does, not only an icon */}
          <Button variant="dashed" disabled={images.full || disabled} onClick={() => picker.current?.click()}>
            <ImagePlus aria-hidden size={16} />
            {t(images.full ? texts.full : 'leadCare.addImage')}
          </Button>
          <span className="hidden min-w-0 truncate text-caption text-ink-meta sm:inline">{t('leads.descriptionImages.hint')}</span>
          <input
            ref={picker}
            type="file"
            accept={NOTE_IMAGE_TYPES}
            multiple
            hidden
            onChange={(event) => {
              images.add([...(event.target.files ?? [])])
              event.target.value = ''
            }}
          />
          <span className="ml-auto flex-none text-caption text-ink-meta tabular-nums">
            {value.length}/{max}
          </span>
        </div>
      </div>
      {/* Decided 17/12/2026 (PDP): no pictures of the customer's papers */}
      {reminder && <p className="text-caption text-ink-meta">{t('leads.noteImages.reminder')}</p>}
    </>
  )
}
