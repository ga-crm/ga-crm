import { useMutation } from '@tanstack/react-query'
import { ImagePlus, MessageSquareHeart, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import type { ClipboardEvent } from 'react'
import { t } from '../i18n'
import { api, errorMessage } from '../lib/api'
import { FEEDBACK, FEEDBACK_KINDS, feedbackKindStatus } from '../lib/feedback'
import { NOTE_IMAGE_TYPES, shrinkImage } from '../lib/noteImages'
import { toast } from '../lib/toast'
import type { FeedbackKind } from '../lib/types'
import { Button, ChoiceChips, Dialog, DialogForm, Field, Textarea } from './ui'

interface Picked {
  key: number
  file: File
  url: string
}

const IMAGE_TYPES = NOTE_IMAGE_TYPES.split(',')

/**
 * Decided 17/12/2026 (owner): feedback on the platform, from the account panel. Anyone in a GA
 * says what is wrong or could be better, with up to three screenshots (picked, or pasted into the
 * text); the GA director reads it, the sender named. `page` is the screen the person had open.
 */
export function FeedbackDialog({ open, page, onClose }: { open: boolean; page: string; onClose: () => void }) {
  const [kind, setKind] = useState<FeedbackKind | ''>('')
  const [body, setBody] = useState('')
  const [images, setImages] = useState<Picked[]>([])
  const nextKey = useRef(0)
  const fileInput = useRef<HTMLInputElement>(null)
  const shown = useRef<Picked[]>([])
  useEffect(() => {
    shown.current = images
  }, [images])
  // The previews' object URLs go when the dialog does
  useEffect(() => {
    return () => {
      for (const image of shown.current) URL.revokeObjectURL(image.url)
    }
  }, [])

  const reset = () => {
    for (const image of images) URL.revokeObjectURL(image.url)
    setImages([])
    setKind('')
    setBody('')
  }
  const add = (files: File[]) => {
    const fitting = files.filter((file) => IMAGE_TYPES.includes(file.type))
    if (fitting.length < files.length) toast.error(t('feedback.imageType'))
    const room = FEEDBACK.images - images.length
    if (fitting.length > room) toast.warning(t('feedback.imagesMax', { count: FEEDBACK.images }))
    const added = fitting.slice(0, Math.max(0, room)).map((file) => ({ key: (nextKey.current += 1), file, url: URL.createObjectURL(file) }))
    if (added.length > 0) setImages((current) => [...current, ...added])
  }
  const remove = (key: number) => {
    setImages((current) => {
      const gone = current.find((image) => image.key === key)
      if (gone) URL.revokeObjectURL(gone.url)
      return current.filter((image) => image.key !== key)
    })
  }
  // A screenshot pasted into the text joins the images; text pastes as usual
  const paste = (event: ClipboardEvent<HTMLTextAreaElement>) => {
    const files = Array.from(event.clipboardData.files)
    if (files.length === 0) return
    event.preventDefault()
    add(files)
  }

  const send = useMutation({
    mutationFn: async () => {
      const form = new FormData()
      form.append('kind', kind)
      form.append('body', body.trim())
      if (page) form.append('page', page.slice(0, 200))
      // Shrunk to 2048 px as JPEG one at a time, without the photo's metadata
      for (const image of images) form.append('files', await shrinkImage(image.file), 'anh.jpg')
      return api.post<{ id: string }>('/feedback', form)
    },
    onSuccess: () => {
      toast.success(t('toast.feedbackSent'), t('toast.feedbackSentNext'))
      reset()
      onClose()
    },
  })
  const close = () => {
    if (!send.isPending) onClose()
  }
  const trimmed = body.trim()

  return (
    <Dialog open={open} onClose={close} title={t('feedback.title')} description={t('feedback.description')} icon={MessageSquareHeart}>
      <DialogForm
        onSubmit={(event) => {
          event.preventDefault()
          send.mutate()
        }}
        onCancel={close}
        submitLabel={t('feedback.send')}
        pending={send.isPending}
        submitDisabled={!kind ? t('feedback.pickKind') : !trimmed ? t('feedback.writeBody') : false}
        error={send.isError ? errorMessage(send.error) : undefined}
      >
        <Field label={t('feedback.kindLabel')} required>
          <ChoiceChips
            id="feedback-kind"
            label={t('feedback.kindLabel')}
            value={kind}
            onChange={(value) => setKind(value as FeedbackKind)}
            options={FEEDBACK_KINDS.map((value) => ({ value, status: feedbackKindStatus(value) }))}
          />
        </Field>
        <Field label={t('feedback.bodyLabel')} htmlFor="feedback-body" required hint={t('feedback.bodyCount', { count: body.length, max: FEEDBACK.bodyMax })}>
          <Textarea
            id="feedback-body"
            rows={6}
            maxLength={FEEDBACK.bodyMax}
            value={body}
            placeholder={t('placeholder.feedback')}
            onChange={(event) => setBody(event.target.value)}
            onPaste={paste}
          />
        </Field>
        <Field label={t('feedback.imagesLabel', { count: FEEDBACK.images })} hint={t('feedback.imagesHint')}>
          <div className="flex flex-wrap items-center gap-2">
            {images.map((image, index) => (
              <div key={image.key} className="relative size-20 overflow-hidden rounded-md border border-band bg-chrome">
                <img src={image.url} alt={t('feedback.imageAlt', { index: index + 1 })} className="size-full object-cover" />
                <button
                  type="button"
                  aria-label={t('feedback.removeImage')}
                  title={t('feedback.removeImage')}
                  onClick={() => remove(image.key)}
                  disabled={send.isPending}
                  className="absolute top-0.5 right-0.5 flex size-5 cursor-pointer items-center justify-center rounded-sm bg-ink/70 text-canvas hover:bg-ink disabled:cursor-default"
                >
                  <X aria-hidden size={14} />
                </button>
              </div>
            ))}
            {images.length < FEEDBACK.images && (
              <Button variant="dashed" onClick={() => fileInput.current?.click()} disabled={send.isPending}>
                <ImagePlus aria-hidden size={16} />
                {t('feedback.addImage')}
              </Button>
            )}
            <input
              ref={fileInput}
              type="file"
              accept={NOTE_IMAGE_TYPES}
              multiple
              hidden
              onChange={(event) => {
                add(Array.from(event.target.files ?? []))
                event.target.value = ''
              }}
            />
          </div>
        </Field>
      </DialogForm>
    </Dialog>
  )
}
