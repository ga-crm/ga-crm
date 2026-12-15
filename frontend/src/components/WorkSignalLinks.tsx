import { Link } from 'react-router-dom'
import { t } from '../i18n'
import type { MessageKey } from '../i18n'
import type { WorkSignals } from '../lib/workSignals'
import { WORK_KINDS } from '../lib/workKinds'
import { WorkHoverCard } from './WorkCard'

/** What each tone looks like with work waiting; with none waiting the link stays grey. */
const TONES = {
  alert: 'border-alert/40 text-alert hover:bg-alert-band',
  warning: 'border-warning/40 text-warning hover:bg-warning-band',
  info: 'border-primary/40 text-primary-deep hover:bg-band-blue',
}
/** Layout A: a pale filled tile with no border; a border of its tone shows on hover. */
const FILLED = {
  alert: 'border-transparent bg-alert-band text-alert hover:border-alert/40',
  warning: 'border-transparent bg-warning-band text-warning hover:border-warning/40',
  info: 'border-transparent bg-band-blue text-primary-deep hover:border-primary/40',
}

interface Signal {
  key: 'tasks' | 'leads' | 'today'
  label: MessageKey
  /** The words after the number in layout A, from 1536 px up, where the GA's name still shows whole. */
  short: MessageKey
  n: number
}

/**
 * Decided 16/12/2026 (owner, layout B): the header's three numbers, each a link to the list behind it:
 * tasks past their due time (red), leads past the GA's contact deadline (amber, LEAD-36) and tasks due
 * today (blue). Counted within the person's reach by the "Hôm nay" board (TASK-5). Decided 16/12/2026
 * (owner, layout A): each opens its list already filtered to what it counts.
 */
export function WorkSignalLinks({ signals, filled }: { signals: WorkSignals; /** Layout A (decided 16/12/2026, owner). */ filled: boolean }) {
  if (!signals.ready) return null
  const items: Signal[] = [
    { key: 'tasks', label: 'header.overdueTasks', short: 'header.overdueTasksShort', n: signals.overdueTasks },
    { key: 'leads', label: 'header.overdueLeads', short: 'header.overdueLeadsShort', n: signals.overdueLeads },
    { key: 'today', label: 'header.todayTasks', short: 'header.todayTasksShort', n: signals.todayTasks },
  ]
  return (
    <ul className="hidden items-center gap-1.5 sm:flex" aria-label={t('header.signals')}>
      {items.map((item) => (
        <li key={item.label}>
          <WorkHoverCard
            kind={item.key}
            signals={signals}
            trigger={(show) => <SignalTile item={item} filled={filled} onFocus={() => show(true)} onBlur={() => show(false)} />}
          />
        </li>
      ))}
    </ul>
  )
}

/** One tile: a link to the list, opening the card (WorkHoverCard) on hover or focus. */
function SignalTile({ item, filled, ...props }: { item: Signal; filled: boolean; onFocus: () => void; onBlur: () => void }) {
  const { key, label, short, n } = item
  const { to, icon: Icon, tone } = WORK_KINDS[key]
  return (
    <Link
      {...props}
      to={to}
      aria-label={t(label, { n })}
      className={`flex h-9 items-center gap-1.5 rounded-md border px-2.5 text-caption font-medium tabular-nums transition-colors duration-200 ease-out motion-reduce:transition-none ${
        n > 0 ? (filled ? FILLED : TONES)[tone] : filled ? 'border-transparent bg-chrome text-ink-meta hover:border-band' : 'border-band text-ink-meta hover:bg-chrome'
      }`}
    >
      <Icon aria-hidden size={16} />
      {n > 99 ? '99+' : n}
      {filled && <span className="hidden font-normal 2xl:inline">{t(short)}</span>}
    </Link>
  )
}
