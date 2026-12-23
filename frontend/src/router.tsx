import type { ComponentType } from 'react'
import { createBrowserRouter, Navigate } from 'react-router-dom'
import { hasPermission, hasRole, isGaDirector, runsGa } from './auth/access'
import { Allow, RequireAuth } from './auth/guards'
import { AppRoot } from './components/AppRoot'
import { AppShell } from './components/AppShell'
import { RouteError } from './components/RouteError'
import { Spinner } from './components/ui'
import { canSeeAssignments, canImport, canImportProducts, canImportLeads, canSyncSheet, canSyncClientSheet, IMPORT_ITEMS, canImportAgents, canEditProducts, canReviewProductCodes, canManageProducts, canReadImports, canSeeCatalog, canSeeLeadReport, canSeeReports, canUseClients, canUseLeads, inTenant, usesAssistant } from './lib/nav'
import { pages } from './lib/pages'
import type { Me } from './lib/types'
import { NotFoundPage } from './pages/ForbiddenPage'

/** Loads a screen's chunk on first visit. `when` is PERM-4: it hides the screen, the API still decides. */
const screen = (load: () => Promise<ComponentType>, when?: (me: Me) => boolean) => async () => {
  const Page = await load()
  return {
    element: when ? (
      <Allow when={when}>
        <Page />
      </Allow>
    ) : (
      <Page />
    ),
  }
}

export const router = createBrowserRouter([
  {
    element: <AppRoot />,
    hydrateFallbackElement: <Spinner fullPage />,
    errorElement: <RouteError />,
    children: [
      { path: '/login', lazy: screen(pages.login) },
      { path: '/invite/:token', lazy: screen(pages.invite) },
      { path: '/reset-password/:token', lazy: screen(pages.resetPassword) },
      // CMP-4: the public lead form, opened by customers from a link or QR code
      { path: '/f/:slug', lazy: screen(pages.publicForm) },
      {
        element: <RequireAuth />,
        children: [
          // USER-16: outside the shell, which would call APIs the account cannot use yet
          { path: '/mfa/setup', lazy: screen(pages.mfaSetup) },
          // Decided 22/12/2026 (owner): the marketing hub sends people here to sign in with the CRM
          { path: '/connect/hub', lazy: screen(pages.hubConnect) },
          {
            element: <AppShell />,
            children: [
              {
                // Inside the shell, so a screen that fails to load keeps the sidebar
                errorElement: <RouteError />,
                children: [
                  { index: true, lazy: screen(pages.home) },
                  { path: 'leads', lazy: screen(pages.leads, canUseLeads) },
                  { path: 'leads/import', lazy: screen(pages.leadImport, canImportLeads) },
                  // Decided 23/12/2026 (owner): the GA's Google Sheet, for the GA director and Admin
                  { path: 'leads/google-sheet', lazy: screen(pages.googleSheet, canSyncSheet) },
                  { path: 'clients/google-sheet', lazy: screen(pages.clientGoogleSheet, canSyncClientSheet) },
                  // Decided 15/12/2026 (owner): the per-agent lead sheet, out of the lead list's tabs
                  { path: 'leads/report', lazy: screen(pages.leadReport, canSeeLeadReport) },
                  // Decided 17/12/2026 (owner): the leads nobody works, for who gives leads out
                  { path: 'leads/pool', lazy: screen(pages.leadPool, (me) => hasPermission(me, 'leads.manage')) },
                  // LEAD-40: the bin, for whoever manages leads
                  { path: 'leads/deleted', lazy: screen(pages.deletedLeads, (me) => hasPermission(me, 'leads.manage')) },
                  { path: 'leads/:id', lazy: screen(pages.leadDetail, canUseLeads) },
                  // Section 16.9 + CMP-5: everyone who sees leads
                  // Section 9.3: everyone in a GA has tasks and a calendar
                  { path: 'tasks', lazy: screen(pages.tasks, inTenant) },
                  { path: 'calendar', lazy: screen(pages.calendar, inTenant) },
                  // Chapter 15: notifications of the person
                  { path: 'notifications', lazy: screen(pages.notifications, inTenant) },
                  { path: 'reports', lazy: screen(pages.reports, canSeeReports) },
                  { path: 'campaigns', lazy: screen(pages.campaigns, canUseLeads) },
                  { path: 'campaigns/:id', lazy: screen(pages.campaignDetail, canUseLeads) },
                  { path: 'clients', lazy: screen(pages.clients, canUseClients) },
                  { path: 'clients/:clientId', lazy: screen(pages.clientDetail, canUseClients) },
                  // TENANT-5: the shared product catalogue, read by everyone in a GA
                  { path: 'products', lazy: screen(pages.products, inTenant) },
                  // Decided 03/12/2026: the director's catalogue screen moved to its own menu entry
                  { path: 'products/manage', element: <Navigate to="/product-catalog" replace /> },
                  { path: 'products/import', lazy: screen(pages.productImport, canImportProducts) },
                  { path: 'products/:code', lazy: screen(pages.productDetail, inTenant) },
                  { path: 'product-catalog', lazy: screen(pages.platformProducts, canEditProducts) },
                  { path: 'agents', lazy: screen(pages.agents, inTenant) },
                  { path: 'imports', lazy: screen(pages.imports, canReadImports) },
                  // Decided 30/11/2026: no screen imports everything; an old link lands on the history
                  { path: 'import-data', lazy: screen(pages.dataImport, (me) => IMPORT_ITEMS.some((item) => item.visible(me))) },
                  { path: 'imports/new', element: <Navigate to="/imports" replace /> },
                  // Decided 30/11/2026: one screen per kind of data, and no two import the same data
                  { path: 'clients/import', lazy: screen(pages.clientImport, canImport) },
                  { path: 'clients/import-all', lazy: screen(pages.clientBookImport, canImport) },
                  { path: 'product-codes', lazy: screen(pages.productCodes, canReviewProductCodes) },
                  { path: 'clients/import/sheet/:key', lazy: screen(pages.importSheet, canImport) },
                  { path: 'agents/import', lazy: screen(pages.agentImport, canImportAgents) },
                  { path: 'activities/import', lazy: screen(pages.activityImport, canImport) },
                  { path: 'imports/:id', lazy: screen(pages.importDetail, canReadImports) },
                  { path: 'users', lazy: screen(pages.users, (me) => hasPermission(me, 'users.manage')) },
                  { path: 'chat', lazy: screen(pages.chat, (me) => !!me.tenant) },
                  { path: 'chat/review', lazy: screen(pages.chatReview, runsGa) },
                  { path: 'feedback', lazy: screen(pages.feedback, isGaDirector) },
                  // Decided 27/11/2026: the director decides; whoever may ask follows their requests
                  { path: 'assignment-requests', lazy: screen(pages.assignmentRequests, canSeeAssignments) },
                  { path: 'users/activity', lazy: screen(pages.userActivity, (me) => !!me.tenant && hasPermission(me, 'users.manage')) },
                  { path: 'permissions', lazy: screen(pages.permissions, runsGa) },
                  // Section 16.8: GAD edits, Admin reads (section 4.3)
                  { path: 'catalog', lazy: screen(pages.catalog, canSeeCatalog) },
                  // Decided 29/11/2026: the director adds lead sources here; Admin reads them
                  { path: 'lead-sources', lazy: screen(pages.leadSources, canSeeCatalog) },
                  // Section 5.2: GAD only
                  // Section 14.10: AI settings of the GA (ai.manage)
                  { path: 'ai', lazy: screen(pages.aiAdmin, (me) => !!me.tenant && hasPermission(me, 'ai.manage')) },
                  { path: 'ga-settings', lazy: screen(pages.gaSettings, (me) => hasRole(me, 'GAD')) },
                  { path: 'audit', lazy: screen(pages.audit, (me) => hasPermission(me, 'audit.view')) },
                  { path: 'platform/tenants', lazy: screen(pages.tenants, (me) => hasRole(me, 'PLATFORM_ADMIN')) },
                  // TENANT-5: the Platform Admin keeps the product catalogue
                  { path: 'platform/products', lazy: screen(pages.platformProducts, canManageProducts) },
                  // Section 8.2: background jobs that failed for good
                  { path: 'platform/job-failures', lazy: screen(pages.jobFailures, (me) => hasRole(me, 'PLATFORM_ADMIN')) },
                  { path: 'platform/monitoring', lazy: screen(pages.monitoring, (me) => hasRole(me, 'PLATFORM_ADMIN')) },
                  // USER-16: the platform-wide MFA switch
                  { path: 'platform/settings', lazy: screen(pages.platformSettings, (me) => hasRole(me, 'PLATFORM_ADMIN')) },
                  { path: 'settings', lazy: screen(pages.settings) },
                  { path: 'settings/appearance', lazy: screen(pages.appearance) },
                  { path: 'settings/password', lazy: screen(pages.password) },
                  { path: 'settings/security', lazy: screen(pages.security) },
                  { path: 'settings/notifications', lazy: screen(pages.notificationSettings, inTenant) },
                  { path: 'settings/assistant', lazy: screen(pages.assistantSettings, usesAssistant) },
                  { path: '*', element: <NotFoundPage /> },
                ],
              },
            ],
          },
        ],
      },
    ],
  },
])
