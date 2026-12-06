import { ApiError, onUnauthenticatedResponse } from './api'

/** Decided 30/11/2026: a next question offered after an answer; `text` keeps tokens such as [L1]. */
export interface AiSuggestion {
  label: string
  text: string
  task: string
}

/** Section 17.13: the events of an answer, in order: meta, delta..., then done or error. */
export type AiStreamEvent =
  | { event: 'meta'; data: { task: string; tier: string; provider: string; model: string } }
  | { event: 'delta'; data: { text: string } }
  | { event: 'tool'; data: { name: string } }
  | { event: 'suggestions'; data: { items: AiSuggestion[] } }
  | { event: 'done'; data: { id: string; names: Record<string, string> } }
  | { event: 'error'; data: { error: string } }

/** One `event:` / `data:` block of a server-sent event stream. */
export function parseEvent(block: string): AiStreamEvent | null {
  let event = ''
  const data: string[] = []
  for (const line of block.split('\n')) {
    if (line.startsWith('event:')) event = line.slice(6).trim()
    else if (line.startsWith('data:')) data.push(line.slice(5).trimStart())
  }
  if (!event || data.length === 0) return null
  try {
    return { event, data: JSON.parse(data.join('\n')) } as AiStreamEvent
  } catch {
    return null
  }
}

/**
 * AI-8: sends a question and calls `onEvent` for each piece of the answer as it arrives.
 * EventSource cannot POST, so the stream is read from fetch. A refusal before the stream
 * (`ai_disabled`, 404) throws an ApiError like any request; stopping uses `signal`.
 */
export async function streamAiAnswer(conversationId: string, text: string, signal: AbortSignal, onEvent: (event: AiStreamEvent) => void, task?: string): Promise<void> {
  let response: Response
  try {
    response = await fetch(`/api/v1/ai/conversations/${encodeURIComponent(conversationId)}/messages`, {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json', Accept: 'text/event-stream' },
      // AI-10: a quick question or a suggestion names its task, so the router is skipped
      body: JSON.stringify(task ? { text, task } : { text }),
      signal,
    })
  } catch (error) {
    if (signal.aborted) return
    throw error instanceof ApiError ? error : new ApiError(0, 'network')
  }
  if (!response.ok || !response.body) {
    const payload = (await response.json().catch(() => ({}))) as { error?: string; issues?: [] }
    const code = payload.error ?? 'internal'
    if (code === 'unauthenticated') onUnauthenticatedResponse()
    throw new ApiError(response.status, code, payload.issues, payload)
  }

  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader()
  let buffer = ''
  try {
    for (;;) {
      const { value, done } = await reader.read()
      if (done) break
      buffer += value
      let end = buffer.indexOf('\n\n')
      while (end >= 0) {
        const parsed = parseEvent(buffer.slice(0, end))
        buffer = buffer.slice(end + 2)
        if (parsed) onEvent(parsed)
        end = buffer.indexOf('\n\n')
      }
    }
  } catch (error) {
    // Stopped by the user: the server keeps what was answered so far
    if (signal.aborted) return
    throw new ApiError(0, 'network', undefined, { cause: error })
  }
}

/** AI-20: tokens such as [L1] or [K1, K2] shown as the names they stand for. */
export function withNames(text: string, names: Record<string, string>): string {
  return text.replace(/\[([KLNAP]\d+(?:\s*,\s*[KLNAP]\d+)*)\]/g, (whole, inner: string) => {
    const parts = inner.split(/\s*,\s*/).map((token) => names[token])
    return parts.every(Boolean) ? parts.join(', ') : whole
  })
}

/** AI-4: the screens the assistant knows; LEAD and CLIENT carry their record's id. */
export type AiContext = 'GENERAL' | 'LEAD' | 'CLIENT' | 'LEAD_LIST' | 'CLIENT_LIST'

const UUID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}'

/**
 * AI-4: the screen the assistant opens on, from the page the person is on. Decided 30/11/2026:
 * only the sales roles' assistant reads CRM data, so the administrator's is always GENERAL.
 */
export function screenContext(pathname: string, roles: readonly string[]): { context: AiContext; ref: string | null } {
  const general = { context: 'GENERAL' as const, ref: null }
  if (!['GAD', 'ADMIN', 'BM', 'UM', 'FC'].some((role) => roles.includes(role))) return general
  const path = pathname.replace(/\/+$/, '')
  const lead = new RegExp(`^/leads/(${UUID})$`, 'i').exec(path)
  if (lead) return { context: 'LEAD', ref: lead[1] }
  const client = new RegExp(`^/clients/(${UUID})$`, 'i').exec(path)
  if (client) return { context: 'CLIENT', ref: client[1] }
  if (path === '/leads') return { context: 'LEAD_LIST', ref: null }
  if (path === '/clients') return { context: 'CLIENT_LIST', ref: null }
  return general
}
