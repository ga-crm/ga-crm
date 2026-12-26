import { CalendarClock, ChevronLeft, ChevronRight } from 'lucide-react'
import { useEffect } from 'react'
import { formatDateTime, t, tDynamic } from '../i18n'
import { type ImagePlace, noteImageUrl } from '../lib/noteImages'
import type { LeadDetail } from '../lib/types'
import { cn } from '@/lib/utils'
import { Badge, Button, Dialog, DialogBody } from './ui'

type Interaction = LeadDetail['interactions'][number]
/** A note, or a lead's description, which has no date and no kind. */
type Note = Pick<Interaction, 'images' | 'note'> & Partial<Pick<Interaction, 'occurredAt' | 'type' | 'outcome'>>

/**
 * Decided 17/12/2026 (owner): an image of a note shown large, like a photo viewer. The arrows (and
 * the arrow keys) step through every image of the lead's notes in the order the list shows them,
 * and the note the image belongs to reads under it. Decided 26/12/2026: the images of the customer's
 * description open the same way, over their own text.
 */
export function NoteImagePreview({ leadId, notes, place = 'note', imageId, onShow, onClose }: { leadId: string; /** In the order the list shows them. */ notes: Note[]; place?: ImagePlace; imageId: string | null; onShow: (id: string) => void; onClose: () => void }) {
  const all = notes.flatMap((note) => note.images.map((image) => ({ image, note })))
  const at = all.findIndex((entry) => entry.image.id === imageId)
  const current = at >= 0 ? all[at] : undefined
  const step = (by: number) => {
    const next = all[at + by]
    if (next) onShow(next.image.id)
  }

  useEffect(() => {
    if (!current) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
        event.preventDefault()
        const next = all[at + (event.key === 'ArrowLeft' ? -1 : 1)]
        if (next) onShow(next.image.id)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('keydown', onKey)
    }
  }, [all, at, current, onShow])

  // The note's own images, to jump between them
  const siblings = current?.note.images ?? []
  return (
    <Dialog size="xl" title={t(place === 'description' ? 'leads.descriptionImages.title' : 'leads.noteImages.title')} open={!!current} onClose={onClose}>
      {current && (
        <DialogBody className="pb-5">
          <div className="relative flex h-[min(56vh,520px)] items-center justify-center overflow-hidden rounded-lg bg-chrome">
            <img
              key={current.image.id}
              src={noteImageUrl(leadId, current.image.id)}
              alt={t('leads.noteImages.open', { n: at + 1 })}
              width={current.image.width}
              height={current.image.height}
              className="max-h-full max-w-full object-contain"
            />
            {all.length > 1 && (
              <>
                <span className="absolute top-2 right-2 rounded-sm bg-canvas/90 px-2 py-0.5 text-caption tabular-nums text-ink-body">{t('leads.noteImages.position', { n: at + 1, total: all.length })}</span>
                {/* Ant Design's button sets its own position, so a frame places it */}
                <span className="absolute top-1/2 left-2 -translate-y-1/2">
                  <Button variant="secondary" aria-label={t('leads.noteImages.previous')} disabled={at === 0} onClick={() => step(-1)}>
                    <ChevronLeft aria-hidden size={18} />
                  </Button>
                </span>
                <span className="absolute top-1/2 right-2 -translate-y-1/2">
                  <Button variant="secondary" aria-label={t('leads.noteImages.next')} disabled={at === all.length - 1} onClick={() => step(1)}>
                    <ChevronRight aria-hidden size={18} />
                  </Button>
                </span>
              </>
            )}
          </div>

          {siblings.length > 1 && (
            <ul className="mt-3 flex flex-wrap gap-2" aria-label={t(place === 'description' ? 'leads.descriptionImages.picked' : 'leads.noteImages.ofNote')}>
              {siblings.map((image, index) => (
                <li key={image.id}>
                  <button
                    type="button"
                    onClick={() => onShow(image.id)}
                    aria-label={t('leads.noteImages.open', { n: index + 1 })}
                    aria-current={image.id === current.image.id}
                    className={cn(
                      'block size-14 cursor-pointer overflow-hidden rounded-md border-2 transition-opacity duration-200 ease-out motion-reduce:transition-none',
                      image.id === current.image.id ? 'border-primary' : 'border-transparent opacity-60 hover:opacity-100',
                    )}
                  >
                    <img src={noteImageUrl(leadId, image.id, true)} alt="" className="size-full object-cover" />
                  </button>
                </li>
              ))}
            </ul>
          )}

          {/* The note this image belongs to */}
          {(current.note.occurredAt || current.note.note) && (
            <section className="mt-4 rounded-lg border border-band bg-canvas px-4 py-3" aria-label={t(place === 'description' ? 'leads.description' : 'leads.noteImages.itsNote')}>
              {current.note.occurredAt && (
                <p className="mb-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-caption text-ink-meta">
                  <span className="inline-flex items-center gap-1.5 tabular-nums">
                    <CalendarClock aria-hidden size={14} className="flex-none" />
                    {formatDateTime(current.note.occurredAt)}
                  </span>
                  {current.note.type && current.note.type !== 'NOTE' && <Badge tone="info">{tDynamic(`interaction.${current.note.type}`, current.note.type)}</Badge>}
                </p>
              )}
              {current.note.outcome && <p className="mb-1 text-caption font-medium text-ink">{current.note.outcome}</p>}
              <p className="text-caption break-words whitespace-pre-wrap text-ink-body">{current.note.note}</p>
            </section>
          )}
        </DialogBody>
      )}
    </Dialog>
  )
}
