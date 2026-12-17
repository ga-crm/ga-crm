import type { LucideIcon } from 'lucide-react'
import type { CSSProperties } from 'react'
import { cn } from '@/lib/utils'
import { t } from '../i18n'
import { bySection, GROUP_HUE, GROUP_TONE, noticeIcon } from '../lib/notificationKinds'
import { notificationAge, notificationDetail, notificationText } from '../lib/notificationLabels'
import { NOTICE_GROUPS } from '../lib/types'
import type { NoticeGroup, NotificationItem } from '../lib/types'
import { ChoiceChips } from './ui'

/**
 * Decided 16/12/2026 (owner): the notices by Vietnam day (today, yesterday, before), each with its
 * group's icon tile, what happened, who it is about and when. `dense` is the bell's panel, with its
 * rows inset and rounded; the page lists them full width.
 */
export function NotificationList({ items, now, onOpen, dense = false }: { items: NotificationItem[]; now: number; onOpen: (item: NotificationItem) => void; dense?: boolean }) {
  return (
    <div className={dense ? 'flex flex-col gap-1 p-2' : 'flex flex-col'}>
      {bySection(items, now).map(({ section, items: rows }) => (
        <section key={`${section}-${rows[0].id}`} aria-label={t(`notification.section.${section}`)}>
          <h3 className={cn('pt-2 pb-1 text-caption font-medium text-ink-meta', dense ? 'px-3' : '')}>{t(`notification.section.${section}`)}</h3>
          <ul className={dense ? 'flex flex-col gap-0.5' : 'divide-y divide-band'}>
            {rows.map((item) => (
              <li key={item.id}>
                <NotificationRow item={item} icon={noticeIcon(item)} now={now} onOpen={onOpen} dense={dense} />
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  )
}

function NotificationRow({ item, icon: Icon, now, onOpen, dense }: { item: NotificationItem; icon: LucideIcon; now: number; onOpen: (item: NotificationItem) => void; dense: boolean }) {
  const hue = GROUP_HUE[item.group] ?? GROUP_HUE.sales
  const detail = notificationDetail(item)
  return (
    <button
      type="button"
      onClick={() => onOpen(item)}
      className={cn('relative flex w-full cursor-pointer items-start gap-3 text-left', dense ? 'rounded-md px-3 py-2.5 hover:bg-band' : 'py-3 hover:bg-chrome', dense && !item.read && 'bg-chrome')}
    >
      {/* The group's hue on a pale tile, as the sidebar's icons in layout A */}
      <span
        aria-hidden
        className="mt-0.5 flex size-8 flex-none items-center justify-center rounded-md"
        style={{ background: `color-mix(in srgb, ${hue} 24%, var(--color-canvas))`, color: `color-mix(in srgb, ${hue} 60%, var(--color-ink))` } as CSSProperties}
      >
        <Icon size={16} />
      </span>
      <span className="min-w-0 flex-1">
        <span className={cn('block', dense ? 'text-caption' : 'text-list', item.read ? 'text-ink-meta' : 'font-medium text-ink')}>{notificationText(item)}</span>
        {detail && <span className="block truncate text-caption text-ink-body" title={detail}>{detail}</span>}
        <span className="block text-caption text-ink-meta">{notificationAge(item.createdAt, now)}</span>
      </span>
      <span aria-hidden className={cn('mt-2 size-2 flex-none rounded-sm', item.read ? 'bg-transparent' : 'bg-primary')} />
      {!item.read && <span className="sr-only">{t('notification.unreadLabel')}</span>}
    </button>
  )
}

/**
 * Decided 16/12/2026 (owner): one group of notices, or all of them, as an even grid of chips so they
 * line up in columns; each names its unread count in brackets, "Khách hàng (3)". `wide` puts them on
 * one row from 1024 px up and three to a row from 640 px (the page), else two to a row (the bell's panel,
 * phones), wide enough for a count and the tick of the picked one.
 */
export function NoticeGroupFilter({ value, onChange, unread, wide = false }: { value: NoticeGroup | ''; onChange: (group: NoticeGroup | '') => void; unread?: Record<NoticeGroup, number>; wide?: boolean }) {
  const named = (label: string, count?: number) => (count ? t('notification.groupCount', { label, count }) : label)
  return (
    <ChoiceChips
      label={t('notification.groupFilter')}
      value={value || ALL}
      onChange={(next) => onChange(next === ALL ? '' : (next as NoticeGroup))}
      // Decided 18/12/2026 (owner): three a row in the bell's panel, so the filter that stays at its top takes two rows
      className={cn('grid w-full gap-2 [&>.choice-chip]:w-full [&>.choice-chip]:px-2', wide ? 'grid-cols-2 sm:grid-cols-3 lg:max-w-5xl lg:grid-cols-6' : 'grid-cols-3')}
      options={[
        { value: ALL, status: { tone: 'blue', icon: null, label: t('notification.group.all') } },
        ...NOTICE_GROUPS.map((group) => ({
          value: group,
          status: { tone: GROUP_TONE[group], icon: null, label: named(t(`notification.group.${group}`), unread?.[group]) },
        })),
      ]}
    />
  )
}

const ALL = 'all'
