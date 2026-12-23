import { describe, expect, it } from 'vitest'
import { IMPORT_ITEMS, NAV_ITEMS, QUICK_ACTIONS, sidebarItems } from '../src/lib/nav'
import type { Me } from '../src/lib/types'

/** The sidebar as a person sees it: group label, then the rows under it, in order. */
const sidebar = (me: Me) => {
  const rows = sidebarItems(me).filter((item) => !item.bottom)
  return [...new Set(rows.map((item) => item.group))].map((group) => [group ?? null, rows.filter((item) => item.group === group).map((item) => item.to)])
}

const person = (roles: string[], permissions: string[], extra: Partial<Me> = {}) =>
  ({ user: { id: 'u1', agentCode: null }, tenant: { id: 't1', name: 'GA', gaCode: 'GA-1' }, roles, permissions, reach: 'TENANT', ...extra }) as unknown as Me

describe('sidebar groups (decided 25/11/2026: one group per kind of work)', () => {
  it('the GA director sees every group, in the order of the working day', () => {
    const head = person(['GAD'], ['users.manage', 'imports.upload', 'imports.view_all', 'imports.agent_tree', 'leads.manage', 'leads.import', 'audit.view', 'ai.manage', 'reports.view_all'])
    expect(sidebar(head)).toEqual([
      [null, ['/', '/leads/report', '/reports', '/assignment-requests']],
      ['nav.groupWork', ['/tasks', '/calendar']],
      // Decided 17/12/2026 (owner): "Lead chưa phân công" right under "Lead hoạt động", for who gives leads out
      ['nav.groupSales', ['/leads', '/leads/pool', '/clients', '/campaigns', '/products']],
      ['nav.groupComms', ['/chat', '/notifications']],
      ['nav.groupTeam', ['/agents', '/users', '/users/activity', '/permissions']],
      // Decided 24/12/2026 (owner): the import screens sit behind one row
      ['nav.groupData', ['/import-data', '/imports']],
      ['nav.groupOversight', ['/audit', '/chat/review', '/feedback']],
      ['nav.groupSetup', ['/lead-sources', '/catalog', '/product-catalog', '/ai', '/ga-settings']],
    ])
  })

  it('the Google Sheet of leads is for who reviews imports and gives leads out (decided 23/12/2026)', () => {
    const cards = (permissions: string[]) => IMPORT_ITEMS.filter((item) => item.visible(person(['ADMIN'], permissions))).map((item) => item.to)
    expect(cards(['imports.review', 'leads.import', 'leads.manage'])).toContain('/leads/google-sheet')
    expect(cards(['leads.import', 'leads.manage'])).not.toContain('/leads/google-sheet')
    // Decided 24/12/2026: of clients too
    expect(cards(['imports.review', 'imports.upload'])).toContain('/clients/google-sheet')
    expect(cards(['imports.upload'])).not.toContain('/clients/google-sheet')
  })

  it('a person with one kind of import keeps its own row, not a page with one card (decided 24/12/2026)', () => {
    const data = (permissions: string[]) => sidebar(person(['FC'], permissions)).find(([group]) => group === 'nav.groupData')?.[1]
    expect(data(['leads.import'])).toEqual(['/leads/import', '/imports'])
    expect(data(['leads.import', 'imports.upload'])).toEqual(['/import-data', '/imports'])
  })

  it('an agent sees only the groups with something in them', () => {
    const fc = person(['FC'], [], { user: { id: 'u2', agentCode: '00100004' }, reach: 'SELF' } as unknown as Partial<Me>)
    expect(sidebar(fc)).toEqual([
      [null, ['/', '/reports']],
      ['nav.groupWork', ['/tasks', '/calendar']],
      ['nav.groupSales', ['/leads', '/clients', '/campaigns', '/products']],
      ['nav.groupComms', ['/chat', '/notifications']],
      ['nav.groupTeam', ['/agents']],
    ])
  })

  // Decided 15/12/2026 (owner): "Báo cáo lead" for lead managers and line managers, not plain agents
  it('a line manager gets the lead report of their line; a plain agent does not', () => {
    const um = person(['UM'], [], { user: { id: 'u3', agentCode: '00100003' }, reach: 'DOWNLINE' } as unknown as Partial<Me>)
    const fc = person(['FC'], [], { user: { id: 'u2', agentCode: '00100004' }, reach: 'SELF' } as unknown as Partial<Me>)
    const rowsOf = (me: Me) => NAV_ITEMS.filter((item) => item.visible(me)).map((item) => item.to)
    expect(rowsOf(um)).toContain('/leads/report')
    expect(rowsOf(fc)).not.toContain('/leads/report')
  })

  it('a Platform Admin sees the platform only', () => {
    const platform = person(['PLATFORM_ADMIN'], [], { tenant: null } as unknown as Partial<Me>)
    expect(sidebar(platform)).toEqual([
      [null, ['/']],
      ['nav.groupPlatform', ['/platform/tenants', '/platform/products', '/platform/job-failures', '/platform/monitoring', '/platform/settings']],
    ])
  })
})

describe('quick adds in the header search (decided 03/12/2026)', () => {
  const quick = (me: Me) => QUICK_ACTIONS.filter((action) => action.visible(me)).map((action) => action.to)

  it('the GA director can add products and catalogue entries from the search', () => {
    const head = person(['GAD'], ['leads.manage', 'campaigns.manage', 'agents.edit_tree'])
    expect(quick(head)).toEqual(['/leads?create=1', '/clients?create=1', '/tasks?create=1', '/campaigns?create=1', '/agents?create=1', '/products?create=1', '/product-catalog?create=1'])
  })

  it('an agent only gets the adds of their own work, never the product catalogue', () => {
    const fc = person(['FC'], [], { user: { id: 'u2', agentCode: '00100004' }, reach: 'SELF' } as unknown as Partial<Me>)
    expect(quick(fc)).toEqual(['/leads?create=1', '/clients?create=1', '/tasks?create=1'])
  })

  it('a GA Admin does not keep the product catalogue', () => {
    const admin = person(['ADMIN'], ['users.manage'])
    expect(quick(admin)).not.toContain('/products?create=1')
    expect(quick(admin)).not.toContain('/product-catalog?create=1')
  })
})
