import { AiAssistant } from './AiAssistant'
import { GlobalSearch } from './GlobalSearch'
import { Menu } from 'lucide-react'
import { Fragment, useMemo } from 'react'
import type { CSSProperties } from 'react'
import { Link, Outlet, useLocation } from 'react-router-dom'
import { Breadcrumb, BreadcrumbItem, BreadcrumbLink, BreadcrumbList, BreadcrumbPage, BreadcrumbSeparator } from '@/components/shadcn/breadcrumb'
import { SidebarInset, SidebarProvider, useSidebar } from '@/components/shadcn/sidebar'
import { useMe } from '../auth/useMe'
import { t } from '../i18n'
import { DialogAccentContext } from '../lib/dialogAccent'
import { activeNavItem, breadcrumbTrail, canUseLeads, groupHue } from '../lib/nav'
import { hasPermission } from '../auth/access'
import type { Crumb } from '../lib/nav'
import type { Me } from '../lib/types'
import { useUnreadBadge } from '../lib/unreadBadge'
import { useWorkSignals } from '../lib/workSignals'
import { useRealtime } from '../lib/realtime'
import { useSidebarCollapsed } from '../lib/useSidebarCollapsed'
import { AccountMenu } from './AccountMenu'
import { ChatButton } from './chat/ChatButton'
import { FloatingChat } from './chat/FloatingChat'
import { DevAccountSwitcher } from './DevAccountSwitcher'
import { NotificationBell } from './NotificationBell'
import { QuickAddLead } from './QuickAddLead'
import { QuickNotes } from './QuickNotes'
import { AppSidebar } from './Sidebar'
import { CONTAINER, IconButton, Logo } from './ui'
import { WorkSignalLinks } from './WorkSignalLinks'

/** The sidebar is 240 px wide (224 px until 29/11/2026, when its rows got roomier), or 56 px collapsed to icons. */
const SIDEBAR_WIDTHS = { '--sidebar-width': '15rem', '--sidebar-width-icon': '3.5rem' } as CSSProperties

/** Below 1024 px the sidebar is a drawer; this opens it. */
function MenuButton() {
  const { openMobile, toggleSidebar } = useSidebar()
  return (
    <IconButton tone="neutral" label={t('nav.openMenu')} aria-expanded={openMobile} onClick={toggleSidebar} className="-ml-2 md:size-11 lg:hidden">
      <Menu aria-hidden size={20} />
    </IconButton>
  )
}

/** The path to the screen: groups as text, screens as links, the current one in ink. */
function Trail({ trail, className }: { trail: Crumb[]; className: string }) {
  return (
    <Breadcrumb aria-label={t('nav.breadcrumb')} className={className}>
      <BreadcrumbList className="flex-nowrap gap-1 text-caption text-ink-nav sm:gap-1.5">
        {trail.map((crumb, index) => {
          const last = index === trail.length - 1
          return (
            <Fragment key={`${crumb.label}-${index}`}>
              <BreadcrumbItem className={`min-w-0 ${last ? '' : 'flex-none'}`}>
                {last ? (
                  <BreadcrumbPage className="truncate font-medium text-ink">{t(crumb.label)}</BreadcrumbPage>
                ) : crumb.to ? (
                  <BreadcrumbLink asChild className="hover:text-ink">
                    <Link to={crumb.to}>{t(crumb.label)}</Link>
                  </BreadcrumbLink>
                ) : (
                  <span>{t(crumb.label)}</span>
                )}
              </BreadcrumbItem>
              {!last && <BreadcrumbSeparator className="flex-none" />}
            </Fragment>
          )
        })}
      </BreadcrumbList>
    </Breadcrumb>
  )
}

/**
 * Application frame sized to the viewport: the page never scrolls, only the content pane does.
 * shadcn/ui SidebarProvider holds the sidebar's state; the app remembers "collapsed" on this browser.
 */
export function AppShell() {
  const { data: me } = useMe()
  const { pathname } = useLocation()
  const [collapsed, setCollapsed] = useSidebarCollapsed()
  useRealtime(me?.user.id)
  return me ? <Frame me={me} pathname={pathname} collapsed={collapsed} setCollapsed={setCollapsed} /> : null
}

function Frame({ me, pathname, collapsed, setCollapsed }: { me: Me; pathname: string; collapsed: boolean; setCollapsed: (collapsed: boolean) => void }) {
  const signals = useWorkSignals(me)
  // Decided 18/12/2026 (owner): unread chat messages on the tab and the app's icon
  useUnreadBadge(me.tenant ? signals.chatUnread : 0)
  // Decided 16/12/2026 (owner): the header follows the sidebar layout picked in Settings. Layout A (light):
  // the waiting work on pale filled tiles with their words, the path to the screen above the page. Layout B
  // (navy): the path in the header, outlined tiles. The role sits in the account panel (decided the same day)
  const layoutA = me.appearance.sidebar === 'light'

  const trail = breadcrumbTrail(me, pathname)
  const screen = activeNavItem(me, pathname)
  const accent = useMemo(() => (screen ? { hue: groupHue(screen), icon: screen.icon } : null), [screen])

  return (
    <DialogAccentContext value={accent}>
      <SidebarProvider open={!collapsed} onOpenChange={(open) => setCollapsed(!open)} style={SIDEBAR_WIDTHS} className="h-dvh min-h-0 overflow-hidden">
        <AppSidebar me={me} />
        {/* Decided 29/11/2026 (Ant Design layout): white header, content on the layout grey with each
            block of a page in a white frame. Decided 16/12/2026 (owner, layout B): the sider is navy, and
            the header carries the path to the screen and the numbers of what is waiting */}
        <SidebarInset className="min-h-0 min-w-0 overflow-hidden bg-chrome">
          <header className="z-30 flex h-15 flex-none items-center justify-between gap-4 border-b border-band bg-canvas px-4">
            {/* Layout A: the GA's name keeps its room; the search box gives way first */}
            <div className={`flex min-w-0 items-center gap-2 overflow-hidden ${layoutA ? 'flex-initial' : 'flex-1'}`}>
              <MenuButton />
              {/* From 1024 px the logo sits at the top of the sidebar */}
              <div className="flex-none lg:hidden">
                <Logo />
              </div>
              <p className={`min-w-0 truncate pl-2 text-nav font-medium text-ink ${layoutA ? 'max-w-64 flex-initial' : 'flex-none max-lg:flex-1'}`}>{me.tenant?.name ?? t('home.platform')}</p>
              {/* From 1024 px the path to the screen follows the GA's name; narrower screens keep it on its own line */}
              {!layoutA && trail.length > 0 && (
                <>
                  <span aria-hidden className="hidden flex-none text-ink-meta lg:inline">
                    /
                  </span>
                  <Trail trail={trail} className="hidden min-w-0 lg:block" />
                </>
              )}
            </div>
            <div className={`flex items-center gap-1 sm:gap-2 ${layoutA ? 'min-w-fit flex-1 justify-end' : 'flex-none'}`}>
              {me.tenant && <WorkSignalLinks signals={signals} filled={layoutA} />}
              <GlobalSearch me={me} fluid={layoutA} />
              {/* NTF-1: notifications belong to a GA's users */}
              {me.tenant && <ChatButton signals={signals} />}
              {me.tenant && <NotificationBell signals={signals} />}
              {/* Testing only: hidden unless DEV_ACCOUNT_SWITCHER is on and this is a development build */}
              {import.meta.env.DEV && <DevAccountSwitcher me={me} />}
              <AccountMenu me={me} />
            </div>
          </header>

          {trail.length > 0 && <Trail trail={trail} className={`${CONTAINER} flex-none pt-3 ${layoutA ? '' : 'lg:hidden'}`} />}

          <main className={`flex min-h-0 flex-1 flex-col overflow-y-auto ${layoutA && trail.length > 0 ? '' : 'lg:pt-3'}`}>
            <Outlet />
          </main>
        </SidebarInset>
        {/* AI-3: the assistant's bubble on every page, for people with ai.use in a GA */}
        {me.tenant && me.permissions.includes('ai.use') && <AiAssistant me={me} />}
        {/* Decided 18/12/2026 (owner): "Sổ tay của tôi", a pen button above the assistant's */}
        {me.tenant && <QuickNotes aboveAssistant={me.permissions.includes('ai.use')} />}
        {/* Decided 18/12/2026 (owner): add a lead from any screen, above the notebook's button */}
        {me.tenant && canUseLeads(me) && <QuickAddLead manages={hasPermission(me, 'leads.manage')} aboveAssistant={me.permissions.includes('ai.use')} />}
        {/* Decided 18/12/2026 (owner): chat in a small window, from a button above "add a lead" */}
        {me.tenant && <FloatingChat meId={me.user.id} slot={canUseLeads(me) ? 2 : 1} aboveAssistant={me.permissions.includes('ai.use')} />}
      </SidebarProvider>
    </DialogAccentContext>
  )
}
