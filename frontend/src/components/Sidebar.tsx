import { useQueryClient } from '@tanstack/react-query'
import { ChevronDown, ChevronLeft, PanelLeftClose, X } from 'lucide-react'
import type { CSSProperties } from 'react'
import { Link } from 'react-router-dom'
import { cn } from '@/lib/utils'
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/shadcn/collapsible'
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuBadge,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarRail,
  useSidebar,
} from '@/components/shadcn/sidebar'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/shadcn/tooltip'
import { t } from '../i18n'
import type { MessageKey } from '../i18n'
import { useNavPath } from '../lib/leadHome'
import { activeNavItem, groupHue, NAV_ITEMS } from '../lib/nav'
import type { NavItem } from '../lib/nav'
import type { Me } from '../lib/types'
import { useNavGroups } from '../lib/useNavGroups'
import type { WorkKind } from '../lib/workKinds'
import { useWorkSignals } from '../lib/workSignals'
import { WorkHoverCard } from './WorkCard'
import type { WorkSignals } from '../lib/workSignals'
import { Logo, TOOLTIP_CLASS } from './ui'

/**
 * The app's rows on shadcn/ui SidebarMenuButton: 44 px on every screen with 14 px inside (roomier
 * since 29/11/2026), and a 40 px square when collapsed to icons. Decided 16/12/2026 (owner, layout B):
 * light text on the navy band, the icon in its group's hue (`--hue`), and the current row lighter with
 * a bar of that hue on its left edge.
 */
const ROW =
  'relative h-11 gap-3 px-3.5 text-caption text-rail-ink hover:bg-rail-hover hover:text-rail-ink [&>svg]:size-[18px] [&>svg]:text-(--hue) ' +
  'before:absolute before:inset-y-2 before:left-0 before:w-[3px] before:rounded-r-sm before:bg-(--hue) before:opacity-0 ' +
  'data-[active=true]:bg-rail-active data-[active=true]:font-medium data-[active=true]:text-rail-ink data-[active=true]:hover:bg-rail-active data-[active=true]:before:opacity-100 ' +
  'group-data-[collapsible=icon]:size-10! group-data-[collapsible=icon]:p-[11px]!'


/**
 * The count beside a row, in its menu group's hue (decided 16/12/2026, owner): the hue darkened enough to
 * carry white text (5:1 at least), on the navy band and the light one alike. It stays white when the row is
 * hovered or current, where shadcn would change it.
 */
/**
 * The count sits at the end of the row; when the sidebar is folded to icons (decided 16/12/2026, owner) it
 * moves onto the icon's top right corner, smaller, ringed in the rail's colour so it reads apart from the tile.
 */
const COUNT = cn(
  'top-1/2! right-2 -translate-y-1/2 rounded-sm text-white!',
  'group-data-[collapsible=icon]:flex! group-data-[collapsible=icon]:-top-1! group-data-[collapsible=icon]:-right-1! group-data-[collapsible=icon]:h-4 group-data-[collapsible=icon]:min-w-4 group-data-[collapsible=icon]:translate-y-0 group-data-[collapsible=icon]:px-1 group-data-[collapsible=icon]:text-[10px] group-data-[collapsible=icon]:leading-none group-data-[collapsible=icon]:outline-2 group-data-[collapsible=icon]:outline-rail'
)
/** The count takes the pointer (shadcn leaves it to the row), with a hit area a little larger than itself. */
const COUNT_HOVER = "pointer-events-auto cursor-default before:absolute before:-inset-1.5 before:content-['']"
const countFill = (item: NavItem) => `color-mix(in srgb, ${groupHue(item)} 55%, var(--color-black))`
function countOf(to: string, signals: WorkSignals): { n: number; label: string; kind: WorkKind } | null {
  if (to === '/tasks') return { n: signals.overdueTasks, label: 'header.overdueTasks', kind: 'tasks' }
  if (to === '/leads') return { n: signals.overdueLeads, label: 'header.overdueLeads', kind: 'leads' }
  if (to === '/assignment-requests') return { n: signals.pendingRequests, label: 'header.pendingRequests', kind: 'requests' }
  if (to === '/chat') return { n: signals.chatUnread, label: 'header.chatUnread', kind: 'chat' }
  if (to === '/notifications') return { n: signals.notificationsUnread, label: 'header.notificationsUnread', kind: 'notifications' }
  return null
}

/** The row's name while the sidebar shows only icons, in the app's tooltip style. */
const tip = (label: string) => ({ children: label, className: TOOLTIP_CLASS, sideOffset: 8 })

/**
 * The navigation (shadcn/ui Sidebar): fixed beside the content from 1024 px up, collapsible to icons
 * with a tooltip per row (Ctrl/⌘ + B, the round button or the rail on its edge, or "Thu gọn"); below 1024 px it opens as
 * a drawer from the menu button. Groups fold and remember it; Settings sits at the bottom.
 */
export function AppSidebar({ me }: { me: Me }) {
  const queryClient = useQueryClient()
  const pathname = useNavPath(me)
  const { isMobile, setOpenMobile, state, toggleSidebar } = useSidebar()
  const collapsed = state === 'collapsed' && !isMobile
  const toggleLabel = collapsed ? t('nav.expand') : t('nav.collapse')

  const items = NAV_ITEMS.filter((item) => item.visible(me) && !item.parent)
  const groups = [...new Set(items.filter((item) => !item.bottom).map((item) => item.group))]
  const current = activeNavItem(me, pathname)
  // A screen opened from a button lights the row it belongs to
  const active = current?.parent ? (items.find((item) => item.to === current.parent) ?? current) : current
  const { isOpen, toggle } = useNavGroups(active?.group)
  const signals = useWorkSignals(me)

  const row = (item: NavItem) => {
    const { to, label, icon: Icon, chunk, prefetch } = item
    const count = countOf(to, signals)
    return (
    <SidebarMenuItem key={to}>
      <SidebarMenuButton asChild isActive={active?.to === to} tooltip={tip(t(label))} className={ROW}>
        <Link
          to={to}
          style={{ '--hue': groupHue(item) } as CSSProperties}
          aria-current={active?.to === to ? 'page' : undefined}
          onClick={() => isMobile && setOpenMobile(false)}
          onPointerEnter={() => {
            void chunk?.()
            if (prefetch) void queryClient.prefetchQuery(prefetch())
          }}
        >
          <Icon aria-hidden />
          <span>{t(label)}</span>
          {count && count.n > 0 && <span className="sr-only">{t(count.label as MessageKey, { n: count.n })}</span>}
        </Link>
      </SidebarMenuButton>
      {count && count.n > 0 && (
        // Decided 16/12/2026 (owner): hovering the count, folded or not, opens the header's card beside it
        <WorkHoverCard
          kind={count.kind}
          signals={signals}
          side="right"
          align="start"
          // The card opens clear of the sidebar's edge, about 8 px past it, folded or not
          sideOffset={collapsed ? 16 : 24}
          trigger={() => (
            <SidebarMenuBadge aria-hidden className={cn(COUNT, COUNT_HOVER)} style={{ background: countFill(item) }}>
              {count.n > 99 ? '99+' : count.n}
            </SidebarMenuBadge>
          )}
        />
      )}
    </SidebarMenuItem>
    )
  }
  const menu = (list: NavItem[]) => <SidebarMenu className="gap-1">{list.map(row)}</SidebarMenu>

  return (
    // Decided 29/11/2026 (Ant Design layout): a white sider with a rule on its edge, beside the
    // grey content. z-20 keeps the edge button above sticky table cells in the content
    <Sidebar collapsible="icon" className="z-20 group-data-[side=left]:border-r group-data-[side=left]:border-rail-line">
      <SidebarHeader className="h-15 flex-none flex-row items-center justify-between overflow-hidden px-3 py-0 group-data-[collapsible=icon]:px-3">
        <Logo compact={collapsed} onNav />
        {isMobile && (
          <button
            type="button"
            aria-label={t('common.close')}
            onClick={() => setOpenMobile(false)}
            className="flex size-11 cursor-pointer items-center justify-center rounded-md text-rail-ink hover:bg-rail-hover"
          >
            <X aria-hidden size={20} />
          </button>
        )}
      </SidebarHeader>

      {/* Collapsed to icons the list can still be taller than the window, so it keeps scrolling.
          It scrolls without showing a bar (`scrollbar-none` in index.css) */}
      <SidebarContent className="scrollbar-none gap-0 overflow-x-hidden group-data-[collapsible=icon]:overflow-y-auto">
        <nav aria-label={t('nav.main')}>
          {groups.map((group) =>
            !group ? (
              <SidebarGroup key="main" className="py-2">
                {menu(items.filter((item) => !item.group && !item.bottom))}
              </SidebarGroup>
            ) : (
              // Collapsed to icons there is nowhere to show a group name, so every row stays reachable
              <Collapsible key={group} open={collapsed || isOpen(group)} onOpenChange={() => toggle(group)} asChild>
                <SidebarGroup className="group/collapsible py-2">
                  <SidebarGroupLabel asChild className="cursor-pointer pr-3.5 pl-3.5 text-rail-meta hover:text-rail-ink">
                    <CollapsibleTrigger disabled={collapsed}>
                      {t(group)}
                      <ChevronDown
                        aria-hidden
                        className="ml-auto size-3.5! transition-transform duration-200 ease-out group-data-[state=closed]/collapsible:-rotate-90 motion-reduce:transition-none"
                      />
                    </CollapsibleTrigger>
                  </SidebarGroupLabel>
                  {/* Folded to icons the group is always open, so nothing clips the counts on the icons' corners */}
                  <CollapsibleContent className="overflow-hidden group-data-[collapsible=icon]:overflow-visible data-[state=closed]:animate-collapsible-up data-[state=open]:animate-collapsible-down">
                    <SidebarGroupContent>{menu(items.filter((item) => item.group === group))}</SidebarGroupContent>
                  </CollapsibleContent>
                </SidebarGroup>
              </Collapsible>
            ),
          )}
        </nav>
      </SidebarContent>

      <SidebarFooter className="gap-0.5">
        {/* Settings: one entry at the bottom, opening the Settings page */}
        {menu(items.filter((item) => item.bottom))}
        {!isMobile && (
          <SidebarMenu>
            <SidebarMenuItem>
              <SidebarMenuButton onClick={toggleSidebar} aria-expanded={!collapsed} tooltip={tip(t('nav.expand'))} className={`${ROW} cursor-pointer [&>svg]:text-rail-meta`}>
                <PanelLeftClose aria-hidden className={`transition-transform duration-200 ease-out motion-reduce:transition-none ${collapsed ? 'rotate-180' : ''}`} />
                <span>{collapsed ? t('nav.expand') : t('nav.collapse')}</span>
              </SidebarMenuButton>
            </SidebarMenuItem>
          </SidebarMenu>
        )}
      </SidebarFooter>
      <SidebarRail />
      {/* The round button on the edge, at mid-height: it never moves when groups open or close.
          Round by the project owner's request (docs/decisions.md), unlike the rest of the kit */}
      {!isMobile && (
        <Tooltip>
          <TooltipTrigger asChild>
            <button
              type="button"
              aria-label={toggleLabel}
              aria-expanded={!collapsed}
              onClick={toggleSidebar}
              className="absolute top-1/2 -right-3.5 z-30 flex size-7 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full border border-band bg-canvas text-ink-meta transition-colors hover:border-primary hover:text-primary"
            >
              <ChevronLeft aria-hidden size={14} className={`transition-transform duration-200 ease-out motion-reduce:transition-none ${collapsed ? 'rotate-180' : ''}`} />
            </button>
          </TooltipTrigger>
          <TooltipContent side="right" sideOffset={8} className={TOOLTIP_CLASS}>
            {toggleLabel}
          </TooltipContent>
        </Tooltip>
      )}
    </Sidebar>
  )
}
