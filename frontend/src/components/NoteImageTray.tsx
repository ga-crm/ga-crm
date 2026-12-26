import { CircleAlert, RotateCcw, X } from 'lucide-react'
import { t } from '../i18n'
import { type ImagePlace, noteImageUrl } from '../lib/noteImages'
import type { NoteImageItem } from '../lib/useNoteImages'
import { Button } from './ui'

/**
 * The images picked for the note being written, each with its progress and a way to drop it. One
 * that did not go up says why in words under the row, with "Thử lại": a phone shows no tooltip.
 */
export function NoteImageTray({ items, place = 'note', onRemove, onRetry }: { items: NoteImageItem[]; place?: ImagePlace; onRemove: (key: string) => void; onRetry: (key: string) => void }) {
  if (items.length === 0) return null
  const failed = items.flatMap((item, index) => (item.status === 'error' ? [{ item, n: index + 1 }] : []))
  return (
    <>
    <ul className="flex flex-wrap gap-2 px-3 pb-2" aria-label={t(place === 'description' ? 'leads.descriptionImages.picked' : 'leads.noteImages.picked')}>
      {items.map((item) => (
        <li key={item.key} className="relative size-16 flex-none overflow-hidden rounded-md border border-band bg-chrome" title={item.error}>
          <img src={item.preview} alt="" className={`size-full object-cover ${item.status === 'done' ? '' : 'opacity-50'}`} />
          {item.status === 'working' && (
            <span className="absolute inset-x-1 bottom-1 h-1 overflow-hidden rounded-sm bg-canvas" role="progressbar" aria-label={t('leads.noteImages.uploading')} aria-valuenow={Math.round(item.progress * 100)}>
              <span className="block h-full bg-primary transition-[width] duration-200 ease-out motion-reduce:transition-none" style={{ width: `${Math.round(item.progress * 100)}%` }} />
            </span>
          )}
          {item.status === 'error' && (
            <span className="absolute inset-0 flex items-center justify-center bg-alert/15 text-alert">
              <CircleAlert aria-label={item.error} size={20} />
            </span>
          )}
          <button
            type="button"
            onClick={() => onRemove(item.key)}
            aria-label={t('leads.noteImages.remove')}
            className="absolute top-0.5 right-0.5 flex size-5 cursor-pointer items-center justify-center rounded-sm bg-ink/70 text-canvas hover:bg-ink"
          >
            <X aria-hidden size={12} />
          </button>
        </li>
      ))}
    </ul>
    {failed.length > 0 && (
      <div className="mx-3 mb-2 rounded-md border border-alert/30 bg-alert-band px-3 py-2 text-caption" role="alert">
        <p className="text-ink-meta">{t(place === 'description' ? 'leads.descriptionImages.fixFirst' : 'leads.noteImages.fixFirst')}</p>
        <ul className="mt-1 flex flex-col gap-1">
          {failed.map(({ item, n }) => (
            <li key={item.key} className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <span className="min-w-0 flex-1 text-alert">{t('leads.noteImages.failedOne', { n, reason: item.error ?? '' })}</span>
              <Button variant="ghost" onClick={() => onRetry(item.key)}>
                <RotateCcw aria-hidden size={14} />
                {t('leads.noteImages.retry')}
              </Button>
              <Button variant="ghost" onClick={() => onRemove(item.key)}>
                {t('leads.noteImages.remove')}
              </Button>
            </li>
          ))}
        </ul>
      </div>
    )}
    </>
  )
}

/** The images of a note or of a lead's description, small; a click opens one at full size. */
export function NoteImageStrip({ leadId, images, onOpen }: { leadId: string; images: { id: string; width: number; height: number }[]; onOpen: (id: string) => void }) {
  if (images.length === 0) return null
  return (
    <ul className="mt-2 flex flex-wrap gap-2">
      {images.map((image, index) => (
        <li key={image.id}>
          <button
            type="button"
            onClick={() => onOpen(image.id)}
            aria-label={t('leads.noteImages.open', { n: index + 1 })}
            className="block size-20 cursor-pointer overflow-hidden rounded-md border border-band bg-chrome transition-colors duration-200 ease-out hover:border-primary motion-reduce:transition-none"
          >
            <img src={noteImageUrl(leadId, image.id, true)} alt="" loading="lazy" className="size-full object-cover" />
          </button>
        </li>
      ))}
    </ul>
  )
}
