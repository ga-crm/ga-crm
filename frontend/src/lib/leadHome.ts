import { useQuery } from '@tanstack/react-query'
import { useLocation } from 'react-router-dom'
import { NAV_ITEMS } from './nav'
import { queries } from './queries'
import type { Me } from './types'

const ACTIVE = '/leads'
const POOL = '/leads/pool'
/** `/leads/<id>`: "pool", "report", "import" and "deleted" are screens of their own. */
const DETAIL = /^\/leads\/([0-9a-f]{8}-[0-9a-f-]{27})$/i
/** What only opens a panel or a form over the list, not part of the list itself. */
const OVERLAYS = ['peek', 'create', 'careLog']

/** What a list hands to the lead it opens, so the lead goes back to that very list: tab, filters, page. */
export function fromList({ pathname, search }: { pathname: string; search: string }): { from: string } {
  const params = new URLSearchParams(search)
  for (const name of OVERLAYS) params.delete(name)
  const rest = params.toString()
  return { from: rest ? `${pathname}?${rest}` : pathname }
}

export interface LeadHome {
  /** The list to go back to, with its filters when the lead was opened from it. */
  to: string
  /** "Lead chưa phân công" rather than "Lead hoạt động". */
  pool: boolean
}

/**
 * Decided 22/12/2026 (owner): a lead goes back to the list it was opened from. Opened another way (a
 * link, a notice, the search), it goes to the list that holds it: "Lead chưa phân công" when nobody
 * has it, for those who see that list.
 */
export function leadHome(state: unknown, assignedAgentCode: string | null | undefined, seesPool: boolean): LeadHome {
  const from = (state as { from?: unknown } | null)?.from
  if (typeof from === 'string') {
    const path = from.split('?')[0]
    if (path === ACTIVE) return { to: from, pool: false }
    if (path === POOL && seesPool) return { to: from, pool: true }
  }
  return assignedAgentCode === null && seesPool ? { to: POOL, pool: true } : { to: ACTIVE, pool: false }
}

/** The list a lead's page goes back to; null on any other screen. Reads the lead the page has loaded, never asks for it. */
export function useLeadHome(me: Me | null | undefined): LeadHome | null {
  const { pathname, state } = useLocation()
  const id = DETAIL.exec(pathname)?.[1]
  const lead = useQuery({ ...queries.lead(id ?? ''), enabled: false })
  if (!id) return null
  const seesPool = !!me && !!NAV_ITEMS.find((item) => item.to === POOL)?.visible(me)
  return leadHome(state, lead.data?.lead.assignedAgentCode, seesPool)
}

/** The path the sidebar and the breadcrumb read: a lead of the pool sits under "Lead chưa phân công". */
export function useNavPath(me: Me | null | undefined): string {
  const { pathname } = useLocation()
  const home = useLeadHome(me)
  return home?.pool ? pathname.replace(ACTIVE, POOL) : pathname
}
