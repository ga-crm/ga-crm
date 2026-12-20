import { AlarmClock, CalendarClock } from 'lucide-react'
import { useState } from 'react'
import { formatDateTime, t } from '../i18n'
import { vietnamDayOf } from '../lib/calendarGrid'

/**
 * Decided 16/12/2026 (owner, table layout B): a time something is due, coloured by how near it is: past
 * in red with an alarm, today in blue as "Hôm nay HH:mm", later in the column's own grey. Vietnam days.
 */
export function DueDate({ at, icon = true }: { at: string; /** Off where the frame already shows an icon (a status tile). */ icon?: boolean }) {
  // The moment the cell was first drawn: a list is refetched often enough for the colour to stay right
  const [now] = useState(() => new Date())
  const shown = formatDateTime(at)
  if (new Date(at) < now)
    return (
      <span className="inline-flex items-center gap-1 font-medium text-cell-red" title={t('due.overdue')}>
        {icon && <AlarmClock aria-hidden size={14} className="flex-none" />}
        {shown}
        <span className="sr-only">{t('due.overdue')}</span>
      </span>
    )
  if (vietnamDayOf(at) === vietnamDayOf(now))
    return (
      <span className="inline-flex items-center gap-1 font-medium text-cell-blue">
        {icon && <CalendarClock aria-hidden size={14} className="flex-none" />}
        {t('due.today', { time: shown.slice(-5) })}
      </span>
    )
  return <>{shown}</>
}

/**
 * Decided 16/12/2026 (owner, table layout B): a day something falls due (a premium), YYYY-MM-DD: past in
 * red, today in blue, within `soonDays` in amber, later plain.
 */
export function DueDay({ day, soonDays = 7 }: { day: string; soonDays?: number }) {
  const [today] = useState(() => vietnamDayOf(new Date()))
  const shown = day.split('-').reverse().join('/')
  if (day < today)
    return (
      <span className="inline-flex items-center gap-1 font-medium text-cell-red" title={t('due.overdue')}>
        <AlarmClock aria-hidden size={14} className="flex-none" />
        {shown}
        <span className="sr-only">{t('due.overdue')}</span>
      </span>
    )
  if (day === today)
    return (
      <span className="inline-flex items-center gap-1 font-medium text-cell-blue">
        <CalendarClock aria-hidden size={14} className="flex-none" />
        {t('due.todayDay')}
      </span>
    )
  const soon = new Date(`${today}T00:00:00Z`)
  soon.setUTCDate(soon.getUTCDate() + soonDays)
  if (day <= soon.toISOString().slice(0, 10))
    return (
      <span className="inline-flex items-center gap-1 font-medium text-cell-amber" title={t('due.soon', { n: soonDays })}>
        <CalendarClock aria-hidden size={14} className="flex-none" />
        {shown}
      </span>
    )
  return <>{shown}</>
}
