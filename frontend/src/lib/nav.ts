import { Activity, BarChart3, Inbox, ChartNoAxesColumn, PackageSearch, Bell, BellRing, Bot, Building2, CalendarDays, ClipboardCheck, ContactRound, FileInput, Files, History, House, IdCard, KeyRound, ListChecks, ListTodo, Megaphone, MessageCircle, MessageSquareHeart, MessagesSquare, Network, Package, PackagePlus, Palette, ScrollText, ServerCrash, Settings, Settings2, Sheet, ShieldCheck, Signpost, Sparkles, Users } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { hasPermission, hasRole, isGaDirector, overseesLine, runsGa } from '../auth/access'
import type { MessageKey } from '../i18n'
import { pages } from './pages'
import { queries } from './queries'
import type { Me } from './types'

export interface NavItem {
  to: string
  label: MessageKey
  icon: LucideIcon
  group?: MessageKey
  visible: (me: Me) => boolean
  /** The screen's code, downloaded on hover so opening it feels instant. */
  chunk?: () => Promise<unknown>
  /** Its data, using the default list the screen opens with. */
  prefetch?: () => { queryKey: readonly unknown[] }
  /** Pinned to the bottom of the sidebar (Settings). */
  bottom?: boolean
  /**
   * Not a sidebar row: the screen is opened from a button on another screen. It still names the
   * breadcrumb, and the sidebar highlights `parent` while it is open.
   */
  parent?: string
}

// Must equal the params each screen builds when its URL has no filters, or the prefetch goes unused
const FIRST_PAGE_WITH_FILTERS = {
  users: { page: 1, pageSize: 25, q: '', status: '', role: '', order: '' },
  tenants: { page: 1, pageSize: 25, q: '', status: '' },
  imports: { page: 1, pageSize: 25 },
  feedback: { page: 1, pageSize: 25 },
}

/** AGT-6: every account inside a GA has a branch to look at, even if it is only their own row. */
export const inTenant = (me: Me) => !!me.tenant
/** AI-3: the assistant belongs to a GA's users with ai.use. */
export const usesAssistant = (me: Me) => !!me.tenant && me.permissions.includes('ai.use')
export const canImport = (me: Me) => hasPermission(me, 'imports.upload')
export const canReadImports = (me: Me) => canImport(me) || hasPermission(me, 'imports.view_all') || hasPermission(me, 'leads.import')
/** LEAD-2 and LEAD-6: lead managers, and anyone with an agent code. */
export const canUseLeads = (me: Me) => hasPermission(me, 'leads.manage') || !!me.user.agentCode
/** RPT-3: agents see their line; GAD, reports.view_all and lead managers see the GA. */
export const canSeeReports = (me: Me) => !!me.tenant && (!!me.user.agentCode || hasRole(me, 'GAD') || hasPermission(me, 'reports.view_all') || hasPermission(me, 'leads.manage'))
/**
 * Decided 15/12/2026 (owner): the per-agent lead sheet, for whoever manages the leads and for a
 * line manager (UM, BM) over the agents of their line.
 */
export const canSeeLeadReport = (me: Me) => hasPermission(me, 'leads.manage') || overseesLine(me)
export const canImportLeads = (me: Me) => hasPermission(me, 'leads.import')
/** Decided 11/12/2026 (owner): only the GA director and Admin import the agent tree (AGT-4). */
export const canImportAgents = (me: Me) => hasPermission(me, 'imports.agent_tree')
/** LEAD-21 for lead managers; open question 4: line managers within their line (`leads.assign_line`). */
export const canAssignLeads = (me: Me) => hasPermission(me, 'leads.manage') || hasRole(me, 'GAD')
/** CUS-5, changed 27/11/2026: the director and Admin see every client, everyone else their own. */
export const canUseClients = (me: Me) => !!me.tenant && (hasRole(me, 'GAD') || hasRole(me, 'ADMIN') || !!me.user.agentCode)
/**
 * Section 16.8 + 4.3: GAD edits the lead catalogue, Admin reads it. `catalog.manage` alone no
 * longer opens it: its only tab, the GA's programmes, gave way to the shared products (TENANT-5).
 */
export const canSeeCatalog = (me: Me) => runsGa(me)
/** Decided 27/11/2026: the director decides assignments; whoever may assign follows their requests. */
export const canSeeAssignments = (me: Me) =>
  !!me.tenant && (hasRole(me, 'GAD') || hasPermission(me, 'leads.manage') || hasPermission(me, 'leads.assign_line') || hasPermission(me, 'clients.assign'))
/** TENANT-5: the shared product catalogue is read by everyone in a GA and kept by the Platform Admin. */
export const canManageProducts = (me: Me) => hasRole(me, 'PLATFORM_ADMIN')
/**
 * Decided 30/11/2026: a GA director keeps the shared catalogue too. Decided 03/12/2026: from a
 * screen of its own under "Thiết lập", apart from the Products page that sales read.
 */
export const canEditProducts = (me: Me) => !!me.tenant && hasRole(me, 'GAD')
/** Decided 09/12/2026: the GA director and Admin decide the product codes client files named. */
export const canReviewProductCodes = (me: Me) => !!me.tenant && hasPermission(me, 'products.review')
/** Decided 11/12/2026 (owner): the customers' products file is for the GA director and Admin, not sales agents. */
export const canImportProductLines = (me: Me) => !!me.tenant && hasPermission(me, 'imports.review')
/** Decided 23/12/2026 (owner): the GA's Google Sheet of leads, for the GA director and Admin. */
/** Decided 24/12/2026 (owner): the GA's Google Sheet of clients, for the same people. */
export const canSyncClientSheet = (me: Me) => !!me.tenant && ['imports.review', 'imports.upload'].every((permission) => hasPermission(me, permission))
export const canSyncSheet = (me: Me) => !!me.tenant && ['imports.review', 'leads.import', 'leads.manage'].every((permission) => hasPermission(me, permission))
/** "Nhập sản phẩm": customers' products, or the types and codes of the catalogue (decided 09/12/2026). */
export const canImportProducts = (me: Me) => canImportProductLines(me) || canEditProducts(me)

const IMPORT_HOME = '/import-data'

/** A way of bringing data in: a card of "Nhập dữ liệu" under its `section`. */
export interface ImportItem extends NavItem {
  section: MessageKey
  description: MessageKey
}

const importScreen = (item: Omit<ImportItem, 'group' | 'parent'>): ImportItem => ({ ...item, group: 'nav.groupData', parent: IMPORT_HOME })

export const IMPORT_ITEMS: ImportItem[] = [
  importScreen({ to: '/leads/import', label: 'nav.leadImport', description: 'dataImport.leads', section: 'dataImport.sectionLeads', icon: ContactRound, visible: canImportLeads, chunk: pages.leadImport }),
  importScreen({ to: '/leads/google-sheet', label: 'nav.googleSheet', description: 'dataImport.googleSheet', section: 'dataImport.sectionLeads', icon: Sheet, visible: canSyncSheet, chunk: pages.googleSheet }),
  // Decided 10/12/2026 (owner): the client, product and product type sheets of one workbook
  importScreen({ to: '/clients/import-all', label: 'nav.clientBookImport', description: 'dataImport.clientBook', section: 'dataImport.sectionClients', icon: Files, visible: canImport, chunk: pages.clientBookImport }),
  importScreen({ to: '/clients/import', label: 'nav.clientImport', description: 'dataImport.clients', section: 'dataImport.sectionClients', icon: IdCard, visible: canImport, chunk: pages.clientImport }),
  importScreen({ to: '/clients/google-sheet', label: 'nav.clientGoogleSheet', description: 'dataImport.clientGoogleSheet', section: 'dataImport.sectionClients', icon: Sheet, visible: canSyncClientSheet, chunk: pages.clientGoogleSheet }),
  importScreen({ to: '/products/import', label: 'nav.productImport', description: 'dataImport.products', section: 'dataImport.sectionClients', icon: Package, visible: canImportProducts, chunk: pages.productImport }),
  importScreen({ to: '/agents/import', label: 'nav.agentImport', description: 'dataImport.agents', section: 'dataImport.sectionAgents', icon: Network, visible: canImportAgents, chunk: pages.agentImport }),
  importScreen({ to: '/activities/import', label: 'nav.activityImport', description: 'dataImport.activities', section: 'dataImport.sectionAgents', icon: Activity, visible: canImport, chunk: pages.activityImport }),
]

/**
 * PERM-4: hides entries the user cannot open. The API still checks every permission.
 * The order is the sidebar's: rows without a group first, then one group per kind of work
 * (docs/decisions.md, 25/11/2026). A group shows only when the person has a row in it.
 */
export const NAV_ITEMS: NavItem[] = [
  // Overview: what is happening, and the numbers behind it
  { to: '/', label: 'nav.home', icon: House, visible: () => true, chunk: pages.home },
  // Decided 15/12/2026 (owner): the lead report right under the home page, outside any group
  { to: '/leads/report', label: 'nav.leadReport', icon: ChartNoAxesColumn, visible: canSeeLeadReport, chunk: pages.leadReport, prefetch: queries.leadTracking },
  { to: '/reports', label: 'nav.reports', icon: BarChart3, visible: canSeeReports, chunk: pages.reports },
  { to: '/assignment-requests', label: 'nav.assignments', icon: ClipboardCheck, visible: canSeeAssignments, chunk: pages.assignmentRequests },
  // The person's own day
  { to: '/tasks', label: 'nav.tasks', icon: ListTodo, group: 'nav.groupWork', visible: inTenant, chunk: pages.tasks },
  { to: '/calendar', label: 'nav.calendar', icon: CalendarDays, group: 'nav.groupWork', visible: inTenant, chunk: pages.calendar },
  // The sales cycle: the lead, the campaign it came from, the client it becomes
  { to: '/leads', label: 'nav.leads', icon: ContactRound, group: 'nav.groupSales', visible: canUseLeads, chunk: pages.leads },
  // Decided 17/12/2026 (owner): the leads nobody works, by why, for who gives leads out
  { to: '/leads/pool', label: 'nav.leadPool', icon: Inbox, group: 'nav.groupSales', visible: (me) => hasPermission(me, 'leads.manage'), chunk: pages.leadPool },
  { to: '/clients', label: 'nav.clients', icon: IdCard, group: 'nav.groupSales', visible: canUseClients, chunk: pages.clients },
  { to: '/campaigns', label: 'nav.campaigns', icon: Megaphone, group: 'nav.groupSales', visible: canUseLeads, chunk: pages.campaigns },
  { to: '/products', label: 'nav.products', icon: Package, group: 'nav.groupSales', visible: inTenant, chunk: pages.products, prefetch: queries.products },
  // Talking to colleagues, and what the system tells you
  { to: '/chat', label: 'nav.chat', icon: MessageCircle, group: 'nav.groupComms', visible: inTenant, chunk: pages.chat, prefetch: queries.chatConversations },
  { to: '/notifications', label: 'nav.notifications', icon: Bell, group: 'nav.groupComms', visible: inTenant, chunk: pages.notifications },
  // People: the agent tree, the accounts and what they may do
  { to: '/agents', label: 'nav.agents', icon: Network, group: 'nav.groupTeam', visible: inTenant, chunk: pages.agents, prefetch: () => queries.agentTree() },
  { to: '/users', label: 'nav.users', icon: Users, group: 'nav.groupTeam', visible: (me) => hasPermission(me, 'users.manage'), chunk: pages.users, prefetch: () => queries.users(FIRST_PAGE_WITH_FILTERS.users) },
  { to: '/users/activity', label: 'nav.userActivity', icon: Activity, group: 'nav.groupTeam', visible: (me) => !!me.tenant && hasPermission(me, 'users.manage'), chunk: pages.userActivity, prefetch: queries.activeUsers },
  { to: '/permissions', label: 'nav.permissions', icon: ShieldCheck, group: 'nav.groupTeam', visible: runsGa, chunk: pages.permissions, prefetch: () => queries.permissions() },
  // Files coming in, one screen per kind of data, and no two import the same data (decided 30/11/2026).
  // Decided 24/12/2026 (owner): behind one row, whose page lists them by what they bring in
  { to: IMPORT_HOME, label: 'nav.dataImport', icon: FileInput, group: 'nav.groupData', visible: (me) => IMPORT_ITEMS.filter((item) => item.visible(me)).length > 1, chunk: pages.dataImport },
  ...IMPORT_ITEMS,
  { to: '/imports', label: 'nav.imports', icon: History, group: 'nav.groupData', visible: canReadImports, chunk: pages.imports, prefetch: () => queries.imports(FIRST_PAGE_WITH_FILTERS.imports) },
  // Looking back at what was done
  { to: '/audit', label: 'nav.audit', icon: ScrollText, group: 'nav.groupOversight', visible: (me) => hasPermission(me, 'audit.view'), chunk: pages.audit },
  { to: '/chat/review', label: 'nav.chatReview', icon: MessagesSquare, group: 'nav.groupOversight', visible: runsGa, chunk: pages.chatReview },
  // Decided 17/12/2026 (owner): feedback on the platform is read by the GA director only
  { to: '/feedback', label: 'nav.feedback', icon: MessageSquareHeart, group: 'nav.groupOversight', visible: isGaDirector, chunk: pages.feedback, prefetch: () => queries.feedback(FIRST_PAGE_WITH_FILTERS.feedback) },
  // How the GA is set up
  { to: '/lead-sources', label: 'nav.leadSources', icon: Signpost, group: 'nav.groupSetup', visible: canSeeCatalog, chunk: pages.leadSources, prefetch: () => queries.leadOptions() },
  { to: '/catalog', label: 'nav.catalog', icon: ListChecks, group: 'nav.groupSetup', visible: canSeeCatalog, chunk: pages.catalog, prefetch: () => queries.leadOptions() },
  { to: '/product-codes', label: 'nav.productCodes', icon: PackageSearch, group: 'nav.groupSetup', visible: canReviewProductCodes, chunk: pages.productCodes, prefetch: () => queries.productCodes('PENDING') },
  { to: '/product-catalog', label: 'nav.productCatalog', icon: PackagePlus, group: 'nav.groupSetup', visible: canEditProducts, chunk: pages.platformProducts, prefetch: queries.platformProducts },
  { to: '/ai', label: 'nav.ai', icon: Bot, group: 'nav.groupSetup', visible: (me) => !!me.tenant && hasPermission(me, 'ai.manage'), chunk: pages.aiAdmin, prefetch: () => queries.aiSettings() },
  { to: '/ga-settings', label: 'nav.settingsGa', icon: Settings2, group: 'nav.groupSetup', visible: (me) => hasRole(me, 'GAD'), chunk: pages.gaSettings, prefetch: () => queries.gaSettings() },
  { to: '/platform/tenants', label: 'nav.tenants', icon: Building2, group: 'nav.groupPlatform', visible: (me) => hasRole(me, 'PLATFORM_ADMIN'), chunk: pages.tenants, prefetch: () => queries.tenants(FIRST_PAGE_WITH_FILTERS.tenants) },
  { to: '/platform/products', label: 'nav.platformProducts', icon: Package, group: 'nav.groupPlatform', visible: canManageProducts, chunk: pages.platformProducts, prefetch: queries.platformProducts },
  // Section 8.2: background jobs that failed for good. No prefetch: every read of it is audited
  { to: '/platform/job-failures', label: 'nav.jobFailures', icon: ServerCrash, group: 'nav.groupPlatform', visible: (me) => hasRole(me, 'PLATFORM_ADMIN'), chunk: pages.jobFailures },
  { to: '/platform/monitoring', label: 'nav.monitoring', icon: Activity, group: 'nav.groupPlatform', visible: (me) => hasRole(me, 'PLATFORM_ADMIN'), chunk: pages.monitoring },
  { to: '/platform/settings', label: 'nav.platformSettings', icon: Settings2, group: 'nav.groupPlatform', visible: (me) => hasRole(me, 'PLATFORM_ADMIN'), chunk: pages.platformSettings, prefetch: () => queries.platformSettings() },
  { to: '/settings', label: 'nav.settings', icon: Settings, bottom: true, visible: () => true, chunk: pages.settings },
]

/**
 * The rows of the sidebar. A screen under another gives way to it, unless that one is not shown: a
 * person with a single kind of import keeps its row instead of a page with one card.
 */
export function sidebarItems(me: Me): NavItem[] {
  const shown = NAV_ITEMS.filter((item) => item.visible(me))
  return shown.filter((item) => !item.parent || !shown.some(({ to }) => to === item.parent))
}

/** An "add" the header search offers: it opens the screen with its create form already open. */
export interface QuickAction {
  to: string
  label: MessageKey
  icon: LucideIcon
  visible: (me: Me) => boolean
}

/**
 * Decided 03/12/2026: the header search also offers the quick adds, each to whoever may use it on its
 * screen. Each target screen opens its form from `?create=1` and checks the same right again.
 */
export const QUICK_ACTIONS: QuickAction[] = [
  { to: '/leads?create=1', label: 'quick.addLead', icon: ContactRound, visible: canUseLeads },
  { to: '/clients?create=1', label: 'quick.addClient', icon: IdCard, visible: canUseClients },
  { to: '/tasks?create=1', label: 'quick.addTask', icon: ListTodo, visible: inTenant },
  { to: '/campaigns?create=1', label: 'quick.addCampaign', icon: Megaphone, visible: (me) => canUseLeads(me) && hasPermission(me, 'campaigns.manage') },
  { to: '/agents?create=1', label: 'quick.addAgent', icon: Network, visible: (me) => inTenant(me) && hasPermission(me, 'agents.edit_tree') },
  { to: '/products?create=1', label: 'quick.addProduct', icon: Package, visible: canEditProducts },
  { to: '/product-catalog?create=1', label: 'quick.addCatalogEntry', icon: PackagePlus, visible: canEditProducts },
]

/** A card on the Settings page; each opens one of the person's own settings screens. */
export interface SettingsItem {
  to: string
  label: MessageKey
  description: MessageKey
  icon: LucideIcon
  visible: (me: Me) => boolean
  chunk: () => Promise<unknown>
}

export const SETTINGS_ITEMS: SettingsItem[] = [
  { to: '/settings/appearance', label: 'settings.appearance', description: 'settings.cardAppearance', icon: Palette, visible: () => true, chunk: pages.appearance },
  { to: '/settings/password', label: 'settings.password', description: 'settings.cardPassword', icon: KeyRound, visible: () => true, chunk: pages.password },
  { to: '/settings/security', label: 'settings.security', description: 'settings.cardSecurity', icon: ShieldCheck, visible: () => true, chunk: pages.security },
  // NTF-1: notifications belong to a GA's users
  { to: '/settings/notifications', label: 'settings.notifications', description: 'settings.cardNotifications', icon: BellRing, visible: inTenant, chunk: pages.notificationSettings },
  // Slice 7e: the assistant's settings and what it remembers, for people who use it
  { to: '/settings/assistant', label: 'settings.assistant', description: 'settings.cardAssistant', icon: Sparkles, visible: usesAssistant, chunk: pages.assistantSettings },
]

/** The settings screen the path is on, for the breadcrumb under "Cài đặt". */
const activeSettingsItem = (pathname: string) => SETTINGS_ITEMS.find((item) => pathname === item.to || pathname.startsWith(`${item.to}/`))

/** Decided 16/12/2026 (owner, layout B): the hue of each menu group, a `--color-group-*` token. */
const GROUP_HUES: Record<string, string> = {
  'nav.groupWork': 'work',
  'nav.groupSales': 'sales',
  'nav.groupComms': 'comms',
  'nav.groupTeam': 'team',
  'nav.groupData': 'data',
  'nav.groupOversight': 'oversight',
  'nav.groupSetup': 'setup',
  'nav.groupPlatform': 'platform',
}
export const groupHue = (item: NavItem) => `var(--color-group-${item.bottom ? 'setup' : (item.group && GROUP_HUES[item.group]) || 'main'})`

/** The most specific entry wins, so /leads/import is not also "Leads", yet /imports/123 is "history". */
export function activeNavItem(me: Me, pathname: string): NavItem | undefined {
  return NAV_ITEMS.filter((item) => item.visible(me))
    .filter(({ to }) => (to === '/' ? pathname === '/' : pathname === to || pathname.startsWith(`${to}/`)))
    .sort((a, b) => b.to.length - a.to.length)[0]
}

/**
 * Section 4.2: where each permission leads. A permission whose feature belongs to a later release
 * slice has no entry yet, and the home page says so rather than offering a dead link.
 */
export const PERMISSION_FEATURES: Partial<Record<string, string>> = {
  'users.manage': '/users',
  'agents.view_all': '/agents',
  'agents.edit_tree': '/agents',
  'imports.upload': '/clients/import',
  'imports.agent_tree': '/agents/import',
  'imports.view_all': '/imports',
  'leads.manage': '/leads',
  'leads.assign_line': '/leads',
  'leads.import': '/leads/import',
  'campaigns.manage': '/campaigns',
  'reports.view_all': '/reports',
  'ai.manage': '/ai',
  'exports.data': '/reports',
  'audit.view': '/audit',
}

/** Screens below a sidebar entry that are not entries themselves, and how the breadcrumb names them. */
const CHILD_SCREENS: { under: string; match: RegExp; label: MessageKey }[] = [
  { under: '/leads', match: /^\/leads\/deleted$/, label: 'leads.deletedTitle' },
  { under: '/leads', match: /^\/leads\/[^/]+$/, label: 'breadcrumb.leadDetail' },
  // Decided 22/12/2026 (owner): not a route; a lead nobody has reads as under its own list (`useNavPath`)
  { under: '/leads/pool', match: /^\/leads\/pool\/[^/]+$/, label: 'breadcrumb.leadDetail' },
  { under: '/campaigns', match: /^\/campaigns\/[^/]+$/, label: 'breadcrumb.campaignDetail' },
  { under: '/clients', match: /^\/clients\/[^/]+$/, label: 'breadcrumb.clientDetail' },
  { under: '/products', match: /^\/products\/[^/]+$/, label: 'breadcrumb.productDetail' },
  { under: '/imports', match: /^\/imports\/[^/]+$/, label: 'breadcrumb.importDetail' },
  { under: '/clients/import', match: /^\/clients\/import\/sheet\/[^/]+$/, label: 'breadcrumb.importSheet' },
]

export interface Crumb {
  label: MessageKey
  /** A screen to go back to; a sidebar group has none. The last crumb is the current page. */
  to?: string
}

/**
 * The breadcrumb of a path: the sidebar group, the screen it was opened from (`parent`), the
 * sidebar entry, then the screen below it (a detail, a settings screen). Only screens link.
 */
export function breadcrumbTrail(me: Me, pathname: string): Crumb[] {
  const current = activeNavItem(me, pathname)
  // The home page has nowhere to come back from, so it shows no breadcrumb
  if (!current || current.to === '/') return []
  const trail: Crumb[] = []
  if (current.group) trail.push({ label: current.group })
  const parent = current.parent ? NAV_ITEMS.find((item) => item.to === current.parent && item.visible(me)) : undefined
  if (parent) trail.push({ label: parent.label, to: parent.to })
  const below =
    current.to === '/settings'
      ? activeSettingsItem(pathname)?.label
      : CHILD_SCREENS.find((child) => child.under === current.to && child.match.test(pathname))?.label
  if (below) trail.push({ label: current.label, to: current.to }, { label: below })
  else trail.push({ label: current.label })
  return trail
}
