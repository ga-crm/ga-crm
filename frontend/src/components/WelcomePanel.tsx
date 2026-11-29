import { useQuery } from '@tanstack/react-query'
import { AlarmClock, Bell, CakeSlice, ChevronRight, Clock, ListTodo } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { t } from '../i18n'
import { canUseClients } from '../lib/nav'
import { queries } from '../lib/queries'
import type { Me } from '../lib/types'
import { Container } from './ui'

const ZONE = 'Asia/Ho_Chi_Minh'

/** DATA-2: the part of the day in Vietnam, which picks the greeting. */
function partOfDay(now: Date): 'morning' | 'noon' | 'afternoon' | 'evening' {
  const hour = Number(new Intl.DateTimeFormat('en-GB', { timeZone: ZONE, hour: '2-digit', hourCycle: 'h23' }).format(now))
  if (hour >= 4 && hour < 11) return 'morning'
  if (hour < 13 && hour >= 11) return 'noon'
  if (hour >= 13 && hour < 18) return 'afternoon'
  return 'evening'
}

/** "Thứ Hai, 30 tháng 11, 2026", in Vietnam time. */
const longDate = (now: Date) => {
  const text = new Intl.DateTimeFormat('vi-VN', { timeZone: ZONE, weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).format(now)
  return text.charAt(0).toUpperCase() + text.slice(1)
}

const clockText = (at: Date) => new Intl.DateTimeFormat('vi-VN', { timeZone: ZONE, hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' }).format(at)

/** The time in Vietnam, ticking each second; its own component, so only it redraws (DATA-2). */
function LiveClock() {
  const [at, setAt] = useState(() => new Date())
  useEffect(() => {
    const timer = setInterval(() => setAt(new Date()), 1000)
    return () => {
      clearInterval(timer)
    }
  }, [])
  return (
    <span className="inline-flex items-center gap-1 font-medium text-on-hero tabular-nums">
      <Clock aria-hidden size={14} />
      <time dateTime={at.toISOString()}>{clockText(at)}</time>
    </span>
  )
}

function Stat({ icon: Icon, label, value, to, alert = false }: { icon: LucideIcon; label: string; value: number | null; to: string; /** Something late: a dot beside the number. */ alert?: boolean }) {
  return (
    <Link
      to={to}
      // Decided 30/11/2026: the tile grows a little and its arrow moves on hover, to say it opens a list
      className="group flex h-full min-w-0 items-center gap-2.5 rounded-md bg-on-hero/10 px-3 py-2.5 text-on-hero transition-[background-color,transform] duration-200 ease-out hover:scale-[1.03] hover:bg-on-hero/15 focus-visible:scale-[1.03] motion-reduce:transition-none motion-reduce:hover:scale-100 @2xl:gap-3 @2xl:px-4 @2xl:py-3"
    >
      <span className="flex size-8 flex-none items-center justify-center rounded-md bg-on-hero/15 @2xl:size-10">
        <Icon aria-hidden size={18} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-1.5 text-subhead leading-tight font-medium tabular-nums">
          {value ?? '–'}
          {alert && !!value && <span aria-hidden className="size-2 rounded-full bg-on-hero" />}
        </span>
        <span className="block truncate text-caption leading-snug text-on-hero/80" title={label}>
          {label}
        </span>
      </span>
      <ChevronRight aria-hidden size={18} className="ml-auto flex-none text-on-hero/60 transition-[transform,color] duration-200 ease-out group-hover:translate-x-0.5 group-hover:text-on-hero motion-reduce:transition-none" />
    </Link>
  )
}

/**
 * Decided 30/11/2026: the home page opens with a greeting for the person and their day, before the
 * dashboard below: the time of day, the date, and what waits for them today, each a way in.
 */
export function WelcomePanel({ me }: { me: Me }) {
  // Read once when the page opens; the greeting need not change while it stays open
  const [now] = useState(() => new Date())
  const inGa = !!me.tenant
  const today = useQuery({ ...queries.today(), enabled: inGa })
  const unread = useQuery({ ...queries.notificationsUnread(), enabled: inGa })
  const data = today.data
  const dueToday = data?.tasks.today.length ?? null
  const overdue = data?.tasks.overdue.length ?? null
  // The same count as the client list's "Sinh nhật tháng này" tab it opens (SIG-1)
  const counts = useQuery({ ...queries.clientCounts(), enabled: inGa && canUseClients(me) })
  const birthdays = counts.data?.birthday ?? null

  return (
    // The home page has no breadcrumb, so the panel keeps the 12 px gap from the header itself
    <Container className="flex-none pt-3 pb-3">
      <section aria-labelledby="welcome-title" className="@container relative overflow-clip rounded-lg bg-hero p-5 text-on-hero md:p-6">
        {/* Decided 30/11/2026: even padding on every side (20 px, 24 px from 768 px), 12 px between tiles as between page blocks */}
        {/* Two soft rings for depth; drawn shapes only, no shadow (design rules) */}
        <span aria-hidden className="pointer-events-none absolute -top-24 -right-16 size-72 rounded-full border-[40px] border-on-hero/5" />
        <span aria-hidden className="pointer-events-none absolute -bottom-28 right-40 size-56 rounded-full border-[28px] border-on-hero/5" />

        {/* Side by side only when the panel itself is wide enough, whatever the sidebar takes */}
        <div className="relative flex flex-col gap-6 @4xl:flex-row @4xl:items-center @4xl:justify-between @4xl:gap-10">
          <div className="min-w-0 @4xl:flex-1">
            <p className="flex flex-wrap items-center gap-x-2 text-caption text-on-hero/80">
              <span>{longDate(now)}</span>
              <span aria-hidden>·</span>
              <LiveClock />
            </p>
            <h1 id="welcome-title" className="mt-2 text-section-title text-on-hero">
              {t(`home.greeting.${partOfDay(now)}`, { name: me.user.name })}
            </h1>
            <p className="mt-3 text-caption text-on-hero/85">
              {inGa && data
                ? t('home.welcomeSummary', { tasks: (dueToday ?? 0) + (overdue ?? 0), leads: data.newLeadsToday ?? data.leads.isNew })
                : t('home.welcomeLine')}
            </p>
          </div>

          {/* Equal tiles: one row height for all, labels on one line */}
          {inGa && (
            <div className="grid auto-rows-fr grid-cols-2 gap-3 @2xl:grid-cols-4 @4xl:w-[30rem] @4xl:flex-none @4xl:grid-cols-2 @7xl:w-[46rem] @7xl:grid-cols-4">
              <Stat icon={ListTodo} label={t('home.statToday')} value={dueToday} to="/tasks" />
              <Stat icon={AlarmClock} label={t('home.statOverdue')} value={overdue} to="/tasks" alert />
              {/* The same count as the bell in the header (shared query) */}
              <Stat icon={Bell} label={t('home.statNotifications')} value={unread.data?.unread ?? null} to="/notifications?view=unread" alert />
              {canUseClients(me) && <Stat icon={CakeSlice} label={t('home.statBirthdays')} value={birthdays} to="/clients?signal=birthday" />}
            </div>
          )}
        </div>
      </section>
    </Container>
  )
}
