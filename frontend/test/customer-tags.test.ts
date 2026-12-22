import { afterEach, describe, expect, it, vi } from 'vitest'
import { api } from '../src/lib/api'
import { alreadyTagged, customerPath, customersOf, keptCustomers, loadCustomerCard } from '../src/lib/customerTags'
import type { TaggedCustomer } from '../src/lib/types'

const lan: TaggedCustomer = { kind: 'LEAD', id: '1', name: 'Nguyễn Thị Lan' }
const minh: TaggedCustomer = { kind: 'CLIENT', id: '2', name: 'Trần Minh' }

/** Decided 22/12/2026 (owner): customers tagged in chat messages. */
describe('customer tags', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('reads the tags of a message, none once it is recalled', () => {
    expect(customersOf({ data: { customers: [lan] }, deletedAt: null })).toEqual([lan])
    expect(customersOf({ data: { customers: [lan] }, deletedAt: '2026-12-22T00:00:00Z' })).toEqual([])
    expect(customersOf({ data: {}, deletedAt: null })).toEqual([])
  })

  it('sends only the customers still named in the text, without their name', () => {
    expect(keptCustomers('Gọi @Trần Minh giúp em', [lan, minh])).toEqual([{ kind: 'CLIENT', id: '2' }])
  })

  it('stops suggesting at a name already picked, not at a part of it', () => {
    expect(['Trần Minh', 'Trần Minh giúp em', 'Trần', 'Trần Minhh'].map((query) => alreadyTagged(query, [minh]))).toEqual([true, true, false, false])
  })

  it('opens the lead or the client', () => {
    expect([customerPath(lan), customerPath(minh)]).toEqual(['/leads/1', '/clients/2'])
  })

  it('asks for the cards of one render together, once each; a customer left out is null', async () => {
    const card = { ...lan, phone: null, phoneShown: false, agents: [], stage: 'NEW', careStatus: null, interest: null }
    const get = vi.spyOn(api, 'get').mockResolvedValue({ items: [card] })
    expect(await Promise.all([loadCustomerCard(lan), loadCustomerCard(minh), loadCustomerCard(lan)])).toEqual([card, null, card])
    expect(get).toHaveBeenCalledTimes(1)
    expect(get).toHaveBeenCalledWith('/chat/customers/cards', { leads: '1', clients: '2' })
  })
})
