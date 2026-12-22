import { ChevronLeft, ChevronRight, Download } from 'lucide-react'
import { useEffect } from 'react'
import { formatDateTime, t } from '../../i18n'
import { chatFileUrl } from '../../lib/api'
import type { ChatImage } from '../../lib/chat'
import { Button, Dialog, DialogBody, LinkButton } from '../ui'

/**
 * Decided 22/12/2026 (owner): an image of a chat opens over the conversation instead of in another
 * tab, as the images of care notes do. The arrows (and the arrow keys) step through every image of
 * the messages on screen, oldest first.
 */
export function ChatImagePreview({ images, imageId, onShow, onClose }: { images: ChatImage[]; imageId: string | null; onShow: (id: string) => void; onClose: () => void }) {
  const at = images.findIndex((image) => image.file.id === imageId)
  // A recalled message takes its image away, which closes the preview
  const current = at >= 0 ? images[at] : undefined
  const previous = images[at - 1]?.file.id
  const next = images[at + 1]?.file.id
  const open = !!current

  useEffect(() => {
    if (!open) return
    const onKey = (event: KeyboardEvent) => {
      const to = event.key === 'ArrowLeft' ? previous : event.key === 'ArrowRight' ? next : undefined
      if (to === undefined) return
      event.preventDefault()
      onShow(to)
    }
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('keydown', onKey)
    }
  }, [open, previous, next, onShow])

  return (
    <Dialog size="xl" title={t('chat.imageTitle')} open={open} onClose={onClose}>
      {current && (
        <DialogBody className="pb-5">
          <div className="relative flex h-[min(68dvh,680px)] items-center justify-center overflow-hidden rounded-lg bg-chrome">
            <img key={current.file.id} src={chatFileUrl(current.file.id)} alt={current.file.name} className="max-h-full max-w-full object-contain" />
            {images.length > 1 && (
              <>
                <span className="absolute top-2 right-2 rounded-sm bg-canvas/90 px-2 py-0.5 text-caption tabular-nums text-ink-body">{t('leads.noteImages.position', { n: at + 1, total: images.length })}</span>
                {/* Ant Design's button sets its own position, so a frame places it */}
                <span className="absolute top-1/2 left-2 -translate-y-1/2">
                  <Button variant="secondary" aria-label={t('leads.noteImages.previous')} disabled={!previous} onClick={() => previous && onShow(previous)}>
                    <ChevronLeft aria-hidden size={18} />
                  </Button>
                </span>
                <span className="absolute top-1/2 right-2 -translate-y-1/2">
                  <Button variant="secondary" aria-label={t('leads.noteImages.next')} disabled={!next} onClick={() => next && onShow(next)}>
                    <ChevronRight aria-hidden size={18} />
                  </Button>
                </span>
              </>
            )}
          </div>
          <div className="mt-3 flex items-center justify-between gap-3">
            <div className="min-w-0 text-caption text-ink-meta">
              <p className="truncate text-ink-body">{current.file.name}</p>
              <p className="truncate">{t('chat.imageSentBy', { name: current.senderName ?? '', time: formatDateTime(current.createdAt) })}</p>
            </div>
            <LinkButton variant="secondary" href={chatFileUrl(current.file.id, true)}>
              <Download aria-hidden size={16} />
              {t('chat.imageDownload')}
            </LinkButton>
          </div>
        </DialogBody>
      )}
    </Dialog>
  )
}
