import { useCallback, useEffect, useRef, useState } from 'react'
import { t } from '../i18n'
import { ApiError, errorMessage } from './api'
import { type ImagePlace, NOTE_IMAGES, shrinkImage, uploadNoteImage, type UploadedImage } from './noteImages'
import { toast } from './toast'

export interface NoteImageItem {
  key: string
  /** A local copy to show while it uploads. */
  preview: string
  status: 'working' | 'done' | 'error'
  progress: number
  image?: UploadedImage
  error?: string
}

/** What an image that did not go up says, with how long to wait when the API set a time. */
function failureText(error: unknown): string {
  const seconds = error instanceof ApiError ? Number(error.details.retryAfter ?? 0) : 0
  if (error instanceof ApiError && error.code === 'upload_rate_limited' && seconds > 0)
    return `${errorMessage(error)} ${t('leads.noteImages.waitFor', { minutes: Math.max(1, Math.ceil(seconds / 60)) })}`
  return errorMessage(error)
}

/** Runs one task at a time, in order. */
function serial() {
  let tail: Promise<unknown> = Promise.resolve()
  return <T>(task: () => Promise<T>): Promise<T> => {
    const run = tail.then(task, task)
    tail = run.catch(() => undefined)
    return run
  }
}

/**
 * The images of the note being written (decided 17/12/2026): each is shrunk, one at a time so a
 * phone holds one decoded photo at most, and sent as soon as it is ready, two at a time; the note
 * then carries the ids of those that arrived. One that failed can be tried again. Decided 26/12/2026:
 * a lead's description takes images the same way; `kept` counts those it already has.
 */
export function useNoteImages(leadId: string | undefined, { place = 'note', kept = 0 }: { place?: ImagePlace; kept?: number } = {}) {
  const most = place === 'description' ? NOTE_IMAGES.perDescription : NOTE_IMAGES.perNote
  const [items, setItems] = useState<NoteImageItem[]>([])
  const aborts = useRef(new Map<string, AbortController>())
  const files = useRef(new Map<string, File>())
  const waiting = useRef<(() => void)[]>([])
  const running = useRef(0)
  const shrinking = useRef(serial())
  // What clear() lets go of; add() reads the list of its own render
  const latest = useRef(items)
  useEffect(() => {
    latest.current = items
  }, [items])

  const patch = (key: string, change: Partial<NoteImageItem>) => setItems((list) => list.map((item) => (item.key === key ? { ...item, ...change } : item)))

  const slot = async () => {
    if (running.current >= NOTE_IMAGES.atOnce) await new Promise<void>((resolve) => waiting.current.push(resolve))
    running.current += 1
  }
  const release = () => {
    running.current -= 1
    waiting.current.shift()?.()
  }

  const start = (key: string) => {
    const file = files.current.get(key)
    if (!file || !leadId) return
    const controller = new AbortController()
    aborts.current.set(key, controller)
    const { signal } = controller
    void (async () => {
      try {
        const shrunk = await shrinking.current(() => shrinkImage(file))
        if (signal.aborted) return
        await slot()
        try {
          const image = await uploadNoteImage(leadId, shrunk, (share) => patch(key, { progress: share }), signal, place)
          patch(key, { status: 'done', progress: 1, image })
        } finally {
          release()
        }
      } catch (error) {
        if (!signal.aborted) patch(key, { status: 'error', error: failureText(error) })
      }
    })()
  }

  const add = (picked: File[]) => {
    const images = picked.filter((file) => file.type.startsWith('image/'))
    if (images.length < picked.length) toast.error(t('errors.image_type'))
    const room = most - kept - items.length
    if (images.length > room) toast.warning(t(place === 'description' ? 'leads.descriptionImages.max' : 'leads.noteImages.max', { count: most }))
    const taken = images.slice(0, Math.max(0, room)).map((file) => ({ file, key: crypto.randomUUID() }))
    for (const { file, key } of taken) files.current.set(key, file)
    setItems((list) => [...list, ...taken.map(({ file, key }) => ({ key, preview: URL.createObjectURL(file), status: 'working' as const, progress: 0 }))])
    for (const { key } of taken) start(key)
  }

  const retry = (key: string) => {
    patch(key, { status: 'working', progress: 0, error: undefined })
    start(key)
  }

  const remove = (key: string) => {
    aborts.current.get(key)?.abort()
    aborts.current.delete(key)
    files.current.delete(key)
    setItems((list) => {
      const gone = list.find((item) => item.key === key)
      if (gone) URL.revokeObjectURL(gone.preview)
      return list.filter((item) => item.key !== key)
    })
  }

  const clear = useCallback(() => {
    for (const controller of aborts.current.values()) controller.abort()
    aborts.current.clear()
    files.current.clear()
    for (const item of latest.current) URL.revokeObjectURL(item.preview)
    setItems([])
  }, [])

  // The page closes: stop what is still sending and let the local copies go
  useEffect(() => {
    return () => {
      clear()
    }
  }, [clear])

  return {
    items,
    add,
    retry,
    remove,
    clear,
    ids: items.flatMap((item) => (item.image ? [item.image.id] : [])),
    busy: items.some((item) => item.status === 'working'),
    failed: items.some((item) => item.status === 'error'),
    full: kept + items.length >= most,
  }
}
