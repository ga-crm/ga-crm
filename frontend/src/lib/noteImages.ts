import { ApiError } from './api'

/** Decided 17/12/2026 (owner): images on a lead's notes; the API checks the same limits. */
export const NOTE_IMAGES = {
  perNote: 5,
  /** Decided 26/12/2026 (owner): the customer's description on the lead page takes images too. */
  perDescription: 10,
  /** The longest side the browser keeps before sending, and the JPEG quality it sends at. */
  longEdge: 2048,
  quality: 0.82,
  /** Uploads at once from one composer. */
  atOnce: 2,
  /** How long to wait before each new try when the API is busy or the network drops. */
  retryMs: [1000, 2000, 4000, 8000],
} as const

/** What the images are picked for; who may add one differs, so the API is told. */
export type ImagePlace = 'note' | 'description'

/** The API's limits: a description (`UpdateLeadDto.description`) and a note (`AddNoteDto.body`). */
export const TEXT_MAX = { description: 2000, note: 4000 } as const

export const NOTE_IMAGE_TYPES = 'image/jpeg,image/png,image/webp'

/** Where the API streams a note's image; the session cookie goes with it, so <img> works directly. */
export const noteImageUrl = (leadId: string, imageId: string, small = false) => `/api/v1/leads/${leadId}/images/${imageId}${small ? '?size=small' : ''}`

/** The size of a photo as shown (turned upright), read from its header without decoding it. */
function shownSize(file: File): Promise<{ width: number; height: number }> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file)
    const image = new Image()
    image.onload = () => {
      URL.revokeObjectURL(url)
      resolve({ width: image.naturalWidth, height: image.naturalHeight })
    }
    image.onerror = () => {
      URL.revokeObjectURL(url)
      reject(new ApiError(415, 'image_unreadable'))
    }
    image.src = url
  })
}

/**
 * Opens a photo already at the size it will be sent. A 48 megapixel photo decoded in full takes
 * about 200 MB, enough to close the tab on a small phone; decoded at 2048 px it takes about 16 MB.
 * A browser that cannot resize while decoding, or turns the photo the wrong way while doing it,
 * decodes it in full instead.
 */
async function openShrunk(file: File): Promise<ImageBitmap> {
  const { width, height } = await shownSize(file)
  const scale = Math.min(1, NOTE_IMAGES.longEdge / Math.max(width, height))
  const target = { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) }
  if (scale < 1) {
    try {
      const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image', resizeWidth: target.width, resizeHeight: target.height, resizeQuality: 'high' })
      // Same shape as the photo shown upright: the resize kept its orientation
      if (bitmap.width === target.width && bitmap.height === target.height) return bitmap
      bitmap.close()
    } catch {
      // Falls back to the full decode below
    }
  }
  try {
    return await createImageBitmap(file, { imageOrientation: 'from-image' })
  } catch {
    throw new ApiError(415, 'image_unreadable')
  }
}

/**
 * Turns a photo upright, shrinks it to 2048 px on its longest side and saves it as JPEG. Drawing it
 * on a canvas keeps only the pixels: the photo's metadata, GPS position included, stays behind.
 * Throws `image_unreadable` for a file the browser cannot open (HEIC on most browsers).
 */
export async function shrinkImage(file: File): Promise<Blob> {
  const bitmap = await openShrunk(file)
  const scale = Math.min(1, NOTE_IMAGES.longEdge / Math.max(bitmap.width, bitmap.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(bitmap.width * scale))
  canvas.height = Math.max(1, Math.round(bitmap.height * scale))
  const context = canvas.getContext('2d')
  if (!context) throw new ApiError(415, 'image_unreadable')
  // JPEG has no transparency: a PNG's clear parts turn white, not black
  context.fillStyle = '#ffffff'
  context.fillRect(0, 0, canvas.width, canvas.height)
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  bitmap.close()
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', NOTE_IMAGES.quality))
  if (!blob) throw new ApiError(415, 'image_unreadable')
  return blob
}

export interface UploadedImage {
  id: string
  width: number
  height: number
}

/** One try: XMLHttpRequest, because fetch cannot report how much of the upload has gone. */
function send(leadId: string, image: Blob, onProgress: (share: number) => void, signal: AbortSignal, place: ImagePlace): Promise<UploadedImage> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest()
    xhr.open('POST', `/api/v1/leads/${leadId}/images${place === 'description' ? '?for=description' : ''}`)
    xhr.withCredentials = true
    xhr.responseType = 'json'
    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable) onProgress(event.loaded / event.total)
    }
    xhr.onload = () => {
      const body = xhr.response as { error?: string } | null
      if (xhr.status >= 200 && xhr.status < 300) return resolve(body as unknown as UploadedImage)
      const wait = Number(xhr.getResponseHeader('Retry-After'))
      reject(new ApiError(xhr.status, body?.error ?? FRONT_DOOR[xhr.status] ?? 'internal', undefined, wait > 0 ? { retryAfter: wait } : {}))
    }
    xhr.onerror = () => reject(new ApiError(0, 'network'))
    xhr.onabort = () => reject(new DOMException('Aborted', 'AbortError'))
    signal.addEventListener('abort', () => xhr.abort(), { once: true })
    const form = new FormData()
    form.append('file', image, 'anh.jpg')
    xhr.send(form)
  })
}

/**
 * Answers that come from nginx or a restarting API, without the API's JSON: what they mean here.
 * nginx's own 429 is a burst from one address, so it is tried again like a busy API.
 */
const FRONT_DOOR: Record<number, string> = { 413: 'image_too_large', 429: 'upload_busy', 502: 'upload_busy', 503: 'upload_busy', 504: 'upload_busy' }

/** Worth another try by itself: a busy or restarting API, or a dropped connection. */
const passing = (error: unknown) => error instanceof ApiError && (error.code === 'upload_busy' || error.code === 'network')

/**
 * Sends one image. While the API is busy or the network drops it tries again after 1, 2, 4 and 8
 * seconds, or after the Retry-After the API gave, whichever is longer.
 */
export async function uploadNoteImage(leadId: string, image: Blob, onProgress: (share: number) => void, signal: AbortSignal, place: ImagePlace = 'note'): Promise<UploadedImage> {
  for (let attempt = 0; ; attempt += 1) {
    try {
      return await send(leadId, image, onProgress, signal, place)
    } catch (error) {
      const backoff = NOTE_IMAGES.retryMs[attempt]
      if (!passing(error) || backoff === undefined || signal.aborted) throw error
      const asked = Number((error as ApiError).details.retryAfter ?? 0) * 1000
      onProgress(0)
      await new Promise((resolve) => setTimeout(resolve, Math.max(backoff, asked)))
      if (signal.aborted) throw error
    }
  }
}
