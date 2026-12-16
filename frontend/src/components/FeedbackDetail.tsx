import { ChevronLeft, ChevronRight } from 'lucide-react'
import { useEffect } from 'react'
import { Link } from 'react-router-dom'
import { cn } from '@/lib/utils'
import { formatDateTime, t } from '../i18n'
import { feedbackImageUrl, feedbackKindStatus } from '../lib/feedback'
import type { FeedbackItem } from '../lib/types'
import { StatusText } from './StatusCell'
import { Button, DialogBody } from './ui'

/** The screenshots of a feedback, small; a click opens one large in the app. */
export function FeedbackThumbs({ item, onOpen }: { item: FeedbackItem; onOpen: (imageId: string) => void }) {
  return (
    <span className="flex flex-wrap gap-1.5">
      {item.images.map((image, index) => (
        <button
          key={image.id}
          type="button"
          onClick={() => onOpen(image.id)}
          aria-label={t('feedback.imageAlt', { index: index + 1 })}
          className="block size-9 flex-none cursor-pointer overflow-hidden rounded-md border border-band bg-chrome transition-colors duration-200 ease-out hover:border-primary motion-reduce:transition-none"
        >
          <img src={feedbackImageUrl(item.id, image.id, true)} alt="" loading="lazy" className="size-full object-cover" />
        </button>
      ))}
    </span>
  )
}

/**
 * Decided 17/12/2026 (owner): one feedback in full. Its screenshots show large, like a photo viewer,
 * inside the app; the arrows (and the arrow keys) step through them. Who sent it, from which screen,
 * and the text read under the image.
 */
export function FeedbackDetail({ item, imageId, onShow, onClose }: { item: FeedbackItem; imageId: string | null; onShow: (imageId: string) => void; onClose: () => void }) {
  const images = item.images
  const found = images.findIndex((image) => image.id === imageId)
  const at = found >= 0 ? found : 0
  const current = images[at]

  useEffect(() => {
    if (images.length < 2) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return
      event.preventDefault()
      const next = images[at + (event.key === 'ArrowLeft' ? -1 : 1)]
      if (next) onShow(next.id)
    }
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('keydown', onKey)
    }
  }, [images, at, onShow])

  return (
    <DialogBody className="pb-5">
      {current && (
        <>
          <div className="relative flex h-[min(56vh,520px)] items-center justify-center overflow-hidden rounded-lg bg-chrome">
            <img
              key={current.id}
              src={feedbackImageUrl(item.id, current.id)}
              alt={t('feedback.imageAlt', { index: at + 1 })}
              width={current.width}
              height={current.height}
              className="max-h-full max-w-full object-contain"
            />
            {images.length > 1 && (
              <>
                <span className="absolute top-2 right-2 rounded-sm bg-canvas/90 px-2 py-0.5 text-caption tabular-nums text-ink-body">{t('leads.noteImages.position', { n: at + 1, total: images.length })}</span>
                {/* Ant Design's button sets its own position, so a frame places it */}
                <span className="absolute top-1/2 left-2 -translate-y-1/2">
                  <Button variant="secondary" aria-label={t('leads.noteImages.previous')} disabled={at === 0} onClick={() => onShow(images[at - 1].id)}>
                    <ChevronLeft aria-hidden size={18} />
                  </Button>
                </span>
                <span className="absolute top-1/2 right-2 -translate-y-1/2">
                  <Button variant="secondary" aria-label={t('leads.noteImages.next')} disabled={at === images.length - 1} onClick={() => onShow(images[at + 1].id)}>
                    <ChevronRight aria-hidden size={18} />
                  </Button>
                </span>
              </>
            )}
          </div>
          {images.length > 1 && (
            <ul className="mt-3 flex flex-wrap gap-2">
              {images.map((image, index) => (
                <li key={image.id}>
                  <button
                    type="button"
                    onClick={() => onShow(image.id)}
                    aria-label={t('feedback.imageAlt', { index: index + 1 })}
                    aria-current={index === at}
                    className={cn(
                      'block size-14 cursor-pointer overflow-hidden rounded-md border-2 transition-opacity duration-200 ease-out motion-reduce:transition-none',
                      index === at ? 'border-primary' : 'border-transparent opacity-60 hover:opacity-100',
                    )}
                  >
                    <img src={feedbackImageUrl(item.id, image.id, true)} alt="" className="size-full object-cover" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </>
      )}

      <section className={cn('rounded-lg border border-band bg-canvas px-4 py-3', current && 'mt-4')}>
        <dl className="grid grid-cols-[max-content_1fr] gap-x-4 gap-y-2 text-caption">
          <dt className="text-ink-meta">{t('feedback.sender')}</dt>
          <dd className="text-ink-body">{[item.author.name, item.author.agentCode].filter(Boolean).join(' · ')}</dd>
          <dt className="text-ink-meta">{t('feedback.kindLabel')}</dt>
          <dd>
            <StatusText status={feedbackKindStatus(item.kind)} />
          </dd>
          <dt className="text-ink-meta">{t('feedback.sentAt')}</dt>
          <dd className="text-ink-body tabular-nums">{formatDateTime(item.createdAt)}</dd>
          <dt className="text-ink-meta">{t('feedback.page')}</dt>
          <dd className="min-w-0 truncate">
            {item.page ? (
              <Link to={item.page} onClick={onClose} className="text-primary hover:underline">
                {item.page}
              </Link>
            ) : (
              <span className="text-ink-meta">-</span>
            )}
          </dd>
        </dl>
        <p className="mt-3 text-link break-words whitespace-pre-wrap text-ink-body">{item.body}</p>
      </section>
    </DialogBody>
  )
}
