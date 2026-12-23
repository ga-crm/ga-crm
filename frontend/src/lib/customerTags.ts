import { api } from './api'
import type { ChatMessage, CustomerCard, CustomerRef, TaggedCustomer } from './types'

/** Decided 22/12/2026 (owner): the customers tagged in chat messages (`@Tên khách`). */

/** What the API accepts in one message. */
export const MAX_CUSTOMERS = 5

/** The customers a message tags (`data.customers`); a recalled message has none. */
export const customersOf = (message: Pick<ChatMessage, 'data' | 'deletedAt'>): TaggedCustomer[] =>
  !message.deletedAt && Array.isArray(message.data?.customers) ? (message.data.customers as TaggedCustomer[]) : []

export const sameCustomer = (a: CustomerRef, b: CustomerRef) => a.kind === b.kind && a.id === b.id

/** The picked customers still named in the text; one whose `@Tên` was deleted is no longer tagged. */
export const keptCustomers = (body: string, picked: TaggedCustomer[]): CustomerRef[] =>
  picked.filter((customer) => body.includes(`@${customer.name}`)).map(({ kind, id }) => ({ kind, id }))

/** What follows "@" is a name already picked, whole, with or without more text after it. */
export const alreadyTagged = (query: string, picked: { name: string }[]) => picked.some(({ name }) => query === name || query.startsWith(`${name} `))

export const customerPath = ({ kind, id }: CustomerRef) => (kind === 'LEAD' ? `/leads/${id}` : `/clients/${id}`)

/** The API gives this many cards of each kind at a time. */
const BATCH = 50
type Waiting = { ref: CustomerRef; resolve: (card: CustomerCard | null) => void; reject: (error: unknown) => void }
let waiting: Waiting[] = []

async function ask(batch: Waiting[]) {
  const idsOf = (kind: CustomerRef['kind']) => [...new Set(batch.filter((item) => item.ref.kind === kind).map((item) => item.ref.id))].join(',')
  try {
    const { items } = await api.get<{ items: CustomerCard[] }>('/chat/customers/cards', { leads: idsOf('LEAD'), clients: idsOf('CLIENT') })
    for (const item of batch) item.resolve(items.find((card) => sameCustomer(card, item.ref)) ?? null)
  } catch (error) {
    for (const item of batch) item.reject(error)
  }
}

/**
 * One card; null when this person may not see the customer or the record is gone. The cards of one
 * render are asked for together, so a long conversation costs one request, not one per message
 * (which is also why it takes no `signal`: a request serves several cards).
 */
export function loadCustomerCard(ref: CustomerRef): Promise<CustomerCard | null> {
  return new Promise((resolve, reject) => {
    if (waiting.length === 0)
      setTimeout(() => {
        const all = waiting
        waiting = []
        for (let at = 0; at < all.length; at += BATCH) void ask(all.slice(at, at + BATCH))
      }, 0)
    waiting.push({ ref, resolve, reject })
  })
}
