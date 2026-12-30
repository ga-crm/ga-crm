import { useEffect, useRef, useState } from 'react'
import { t } from '../i18n'
import { errorMessage } from './api'
import { type ImagePlace, NOTE_IMAGES, shrinkImage, uploadNoteImage } from './noteImages'
import { toast } from './toast'
import type { NoteImageItem } from './useNoteImages'

/** What happened to the images of a new lead: those that arrived, and why the first of the others did not. */
export interface SentImages {
  ids: string[]
  failed: number
  reason: unknown
}

/**
 * Sends images one after another to a lead that now exists. One that fails does not stop the rest:
 * the lead is already there, so what can be kept is kept.
 */
export async function sendImages(leadId: string, images: Blob[], place: ImagePlace, onNext: () => void, upload = uploadNoteImage): Promise<SentImages> {
  const sent: SentImages = { ids: [], failed: 0, reason: null }
  const { signal } = new AbortController()
  for (const image of images) {
    onNext()
    try {
      sent.ids.push((await upload(leadId, image, () => undefined, signal, place)).id)
    } catch (error) {
      sent.failed += 1
      sent.reason ??= error
    }
  }
  return sent
}

/**
 * Decided 30/12/2026 (owner): images picked for the description or the first note (`place`) of a lead
 * that does not exist yet.
 * An upload needs its lead, so they stay in the browser: each is shrunk when picked, which also tells
 * at once that a file cannot be read, and `blobs` go up after the lead is added (`sendImages`).
 */
export function usePickedImages(place: ImagePlace) {
  const most = place === 'description' ? NOTE_IMAGES.perDescription : NOTE_IMAGES.perNote
  const [items, setItems] = useState<(NoteImageItem & { blob?: Blob })[]>([])
  const files = useRef(new Map<string, File>())
  // One photo decoded at a time, as a phone has little memory
  const tail = useRef<Promise<unknown>>(Promise.resolve())
  const latest = useRef(items)
  useEffect(() => {
    latest.current = items
  }, [items])
  useEffect(() => {
    return () => {
      for (const item of latest.current) URL.revokeObjectURL(item.preview)
    }
  }, [])

  const patch = (key: string, change: Partial<NoteImageItem & { blob: Blob }>) => setItems((list) => list.map((item) => (item.key === key ? { ...item, ...change } : item)))
  const shrink = (key: string) => {
    tail.current = tail.current.then(async () => {
      // Taken off while it waited
      const file = files.current.get(key)
      if (!file) return
      try {
        patch(key, { status: 'done', progress: 1, blob: await shrinkImage(file) })
      } catch (error) {
        patch(key, { status: 'error', error: errorMessage(error) })
      }
    })
  }

  const add = (picked: File[]) => {
    const images = picked.filter((file) => file.type.startsWith('image/'))
    if (images.length < picked.length) toast.error(t('errors.image_type'))
    const room = most - items.length
    if (images.length > room) toast.warning(t(place === 'description' ? 'leads.descriptionImages.max' : 'leads.noteImages.max', { count: most }))
    const taken = images.slice(0, Math.max(0, room)).map((file) => ({ file, key: crypto.randomUUID() }))
    for (const { file, key } of taken) files.current.set(key, file)
    setItems((list) => [...list, ...taken.map(({ file, key }) => ({ key, preview: URL.createObjectURL(file), status: 'working' as const, progress: 0 }))])
    for (const { key } of taken) shrink(key)
  }

  const retry = (key: string) => {
    patch(key, { status: 'working', progress: 0, error: undefined })
    shrink(key)
  }

  const remove = (key: string) => {
    files.current.delete(key)
    const gone = items.find((item) => item.key === key)
    if (gone) URL.revokeObjectURL(gone.preview)
    setItems((list) => list.filter((item) => item.key !== key))
  }

  return {
    items,
    add,
    retry,
    remove,
    blobs: items.flatMap((item) => (item.blob ? [item.blob] : [])),
    busy: items.some((item) => item.status === 'working'),
    failed: items.some((item) => item.status === 'error'),
    full: items.length >= most,
  }
}
