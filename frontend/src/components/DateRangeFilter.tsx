import { FilterField, Input, Segmented } from './ui'
import { t } from '../i18n'
import type { MessageKey } from '../i18n'
import { PAST_PRESETS, dateRangeProblem, pastRange } from '../lib/dateRange'
import type { PastPreset } from '../lib/dateRange'
import { toast } from '../lib/toast'

/**
 * Decided 15/12/2026 (owner): "Từ ngày – Đến ngày" over what already happened, with quick picks.
 * The calendars cannot reach past today or put the end before the start, and a typed day is checked
 * the same way before it is used (`dateRangeProblem`); the API checks it again. An empty end is open.
 */
export function DateRangeFilter({
  from,
  to,
  today,
  onChange,
}: {
  from: string
  to: string
  today: string
  onChange: (range: { from: string; to: string }) => void
}) {
  const apply = (next: { from: string; to: string }, changed: 'from' | 'to') => {
    const problem = dateRangeProblem(next, today, changed)
    if (problem) toast.warning(t(`filter.date.${problem}` as MessageKey))
    else onChange(next)
  }
  // A range open at both ends covers every day so far, as "Tới nay" does
  const preset = !from && !to ? 'toDate' : PAST_PRESETS.find((key) => {
    const range = pastRange(key, today)
    return range.from === from && range.to === to
  })
  return (
    <>
      {/* The two ends stay side by side, a dash between them, so the pair reads as one range */}
      <div className="flex w-full items-center gap-2 sm:w-auto sm:flex-none">
      <FilterField label={t('filter.date.from')} className="min-w-0 flex-1 sm:w-40 sm:flex-none">
        <Input type="date" value={from} min="1900-01-01" max={to || today} onChange={(event) => apply({ from: event.target.value, to }, 'from')} />
      </FilterField>
      <span aria-hidden className="flex-none text-ink-meta">–</span>
      <FilterField label={t('filter.date.to')} className="min-w-0 flex-1 sm:w-40 sm:flex-none">
        <Input type="date" value={to} min={from || '1900-01-01'} max={today} onChange={(event) => apply({ from, to: event.target.value }, 'to')} />
      </FilterField>
      </div>
      <Segmented<PastPreset>
        label={t('filter.date.presets')}
        value={preset ?? null}
        options={PAST_PRESETS.map((key) => ({ value: key, label: t(`filter.date.preset.${key}` as MessageKey) }))}
        onValueChange={(key) => onChange(pastRange(key, today))}
        // Pressing the chosen pick again opens the range to every day
        onClear={() => onChange({ from: '', to: '' })}
        // On a phone the picks share the width instead of running off the screen
        className="w-full sm:w-auto [&>*]:min-w-0 [&>*]:flex-1 [&>*]:px-1 [&>*]:whitespace-normal sm:[&>*]:flex-none sm:[&>*]:whitespace-nowrap sm:[&>*]:px-3"
      />
    </>
  )
}
