import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError } from '../src/lib/api'
import { uploadNoteImage } from '../src/lib/noteImages'

/** One answer per request: a status and, when the API sent them, its code and Retry-After. */
type Answer = { status: number; error?: string; retryAfter?: number } | 'drop'

let urls: string[] = []

function fakeServer(answers: Answer[]) {
  const sent: number[] = []
  urls = []
  class FakeXhr {
    status = 0
    response: unknown = null
    upload = { onprogress: null }
    withCredentials = false
    responseType = ''
    onload: (() => void) | null = null
    onerror: (() => void) | null = null
    onabort: (() => void) | null = null
    private retryAfter?: number
    open(_method: string, url: string) {
      urls.push(url)
    }
    abort() {
      this.onabort?.()
    }
    getResponseHeader(name: string) {
      return name === 'Retry-After' && this.retryAfter ? String(this.retryAfter) : null
    }
    send() {
      sent.push(Date.now())
      const answer = answers.shift() ?? { status: 201 }
      queueMicrotask(() => {
        if (answer === 'drop') return this.onerror?.()
        this.status = answer.status
        this.retryAfter = answer.retryAfter
        this.response = answer.status === 201 ? { id: 'img', width: 1, height: 1 } : answer.error ? { error: answer.error } : null
        this.onload?.()
      })
    }
  }
  vi.stubGlobal('XMLHttpRequest', FakeXhr)
  return sent
}

const go = (signal = new AbortController().signal) => uploadNoteImage('lead', new Blob(['x']), () => undefined, signal)

describe('uploading a note image (decided 17/12/2026)', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })
  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  it('tells the API when the image is for the description, which others may add to (decided 26/12/2026)', async () => {
    fakeServer([])
    await go()
    expect(urls).toEqual(['/api/v1/leads/lead/images'])
    fakeServer([])
    await uploadNoteImage('lead', new Blob(['x']), () => undefined, new AbortController().signal, 'description')
    expect(urls).toEqual(['/api/v1/leads/lead/images?for=description'])
  })

  it('tries again while the API is busy or the network drops, waiting at least what the API asked', async () => {
    const sent = fakeServer(['drop', { status: 503, error: 'upload_busy', retryAfter: 5 }, { status: 502 }])
    const done = go()
    await vi.runAllTimersAsync()
    await expect(done).resolves.toMatchObject({ id: 'img' })
    expect(sent.map((at) => at - sent[0])).toEqual([0, 1000, 1000 + 5000, 1000 + 5000 + 4000])
  })

  it('reads the answers of nginx: too large is too large, too many is busy', async () => {
    fakeServer([{ status: 413 }])
    const large = go().catch((error: unknown) => error)
    await vi.runAllTimersAsync()
    expect(await large).toMatchObject({ code: 'image_too_large' })

    const sent = fakeServer([{ status: 429 }])
    const crowd = go()
    await vi.runAllTimersAsync()
    await expect(crowd).resolves.toMatchObject({ id: 'img' })
    expect(sent).toHaveLength(2)
  })

  it('stops at once on a refusal, keeping how long to wait; gives up after four more tries', async () => {
    fakeServer([{ status: 429, error: 'upload_rate_limited', retryAfter: 300 }])
    const held = go().catch((error: unknown) => error)
    await vi.runAllTimersAsync()
    const error = (await held) as ApiError
    expect(error.code).toBe('upload_rate_limited')
    expect(error.details.retryAfter).toBe(300)

    const sent = fakeServer(['drop', 'drop', 'drop', 'drop', 'drop'])
    const lost = go().catch((caught: unknown) => caught)
    await vi.runAllTimersAsync()
    expect(await lost).toMatchObject({ code: 'network' })
    expect(sent).toHaveLength(5)
  })
})
