import { describe, expect, it } from 'vitest'
import { breadcrumbTrail } from '../src/lib/nav'
import type { Me } from '../src/lib/types'

const head = {
  user: { id: 'u1', agentCode: null },
  tenant: { id: 't1', name: 'GA', gaCode: 'GA-1' },
  roles: ['GA_HEAD'],
  permissions: ['users.manage', 'imports.upload', 'imports.view_all', 'imports.review', 'imports.agent_tree', 'leads.manage', 'leads.import'],
  reach: 'TENANT',
} as unknown as Me

const trail = (path: string) => breadcrumbTrail(head, path).map((crumb) => [crumb.label, crumb.to ?? null])

describe('breadcrumb', () => {
  it('shows the group, then the page; a group is not a link', () => {
    expect(trail('/agents')).toEqual([
      ['nav.groupTeam', null],
      ['nav.agents', null],
    ])
    // A row without a group stands alone
    expect(trail('/reports')).toEqual([['nav.reports', null]])
  })

  it('decided 24/12/2026: each import screen goes under "Nhập dữ liệu", which links back, not under the history', () => {
    expect(trail('/activities/import')).toEqual([
      ['nav.groupData', null],
      ['nav.dataImport', '/import-data'],
      ['nav.activityImport', null],
    ])
    // Not a product named "import" (07/12/2026)
    expect(trail('/products/import')).toEqual([
      ['nav.groupData', null],
      ['nav.dataImport', '/import-data'],
      ['nav.productImport', null],
    ])
    expect(trail('/agents/import')).toEqual([
      ['nav.groupData', null],
      ['nav.dataImport', '/import-data'],
      ['nav.agentImport', null],
    ])
  })

  it('a detail goes under its list, which links back', () => {
    expect(trail('/imports/01a1da14-b150-72ce-b3a1-423117eae06b')).toEqual([
      ['nav.groupData', null],
      ['nav.imports', '/imports'],
      ['breadcrumb.importDetail', null],
    ])
    expect(trail('/leads/deleted').at(-1)).toEqual(['leads.deletedTitle', null])
    expect(trail('/leads/abc').slice(1)).toEqual([
      ['nav.leads', '/leads'],
      ['breadcrumb.leadDetail', null],
    ])
    // Decided 22/12/2026: a lead nobody has reads as under "Lead chưa phân công" (`useNavPath`)
    expect(trail('/leads/pool/abc').slice(1)).toEqual([
      ['nav.leadPool', '/leads/pool'],
      ['breadcrumb.leadDetail', null],
    ])
    expect(trail('/leads/pool').at(-1)).toEqual(['nav.leadPool', null])
    // TENANT-5: a product code keeps its own shape in the path
    expect(trail('/products/DEMO-ULP-01')).toEqual([
      ['nav.groupSales', null],
      ['nav.products', '/products'],
      ['breadcrumb.productDetail', null],
    ])
    // Its own sidebar entry wins over "a detail of the lead list"
    expect(trail('/leads/import').at(-1)).toEqual(['nav.leadImport', null])
  })

  it('settings screens go under Cài đặt; the home page has none', () => {
    expect(trail('/settings/security')).toEqual([
      ['nav.settings', '/settings'],
      ['settings.security', null],
    ])
    expect(trail('/settings')).toEqual([['nav.settings', null]])
    expect(trail('/')).toEqual([])
  })
})
