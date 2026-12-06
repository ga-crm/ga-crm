import { describe, expect, it } from 'vitest'
import { screenContext } from '../src/lib/aiStream'

const LEAD = '0193a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b'

describe('AI-4: the screen the assistant opens on', () => {
  it('follows the page for the sales roles', () => {
    expect(screenContext(`/leads/${LEAD}`, ['FC'])).toEqual({ context: 'LEAD', ref: LEAD })
    expect(screenContext(`/clients/${LEAD}/`, ['GAD'])).toEqual({ context: 'CLIENT', ref: LEAD })
    expect(screenContext('/leads', ['UM', 'FC'])).toEqual({ context: 'LEAD_LIST', ref: null })
    expect(screenContext('/clients', ['FC'])).toEqual({ context: 'CLIENT_LIST', ref: null })
    expect(screenContext('/leads/import', ['FC'])).toEqual({ context: 'GENERAL', ref: null })
    expect(screenContext('/calendar', ['FC'])).toEqual({ context: 'GENERAL', ref: null })
  })

  it('decided 04/12/2026: the administrator runs the GA with the director, so its assistant follows the screen too', () => {
    expect(screenContext(`/leads/${LEAD}`, ['ADMIN'])).toEqual({ context: 'LEAD', ref: LEAD })
  })
})
