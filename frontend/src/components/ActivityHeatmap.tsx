import { useState } from 'react'
import type { CSSProperties, PointerEvent } from 'react'
import { EmptyState } from './ui'
import { t } from '../i18n'
import type { MessageKey } from '../i18n'
import { fitColumn } from '../lib/columnWidth'
import { daysBetween, heatLevel } from '../lib/heatmap'
import type { ReportRow } from '../lib/types'

// The data colour mixed into the canvas, so every theme and dark mode keep their own steps
const LEVEL_MIX = [0, 30, 55, 78, 100]
const levelStyle = (level: number): CSSProperties =>
  level === 0 ? {} : { backgroundColor: `color-mix(in oklab, var(--color-chart-1) ${LEVEL_MIX[level]}%, var(--color-canvas))` }

const CELL = 22
/** The narrowest a day may get before the grid scrolls sideways (a long period). */
const MIN_DAY = 16
const GAP = 2
const WEEKDAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'] as const
const weekdayOf = (day: string) => WEEKDAYS[new Date(`${day}T00:00:00Z`).getUTCDay()]
const showDay = (day: string) => `${day.slice(8, 10)}/${day.slice(5, 7)}/${day.slice(0, 4)}`

interface HeatRow {
  key: string
  name: string
  activities: number[]
  comments: number[]
  notes: number[]
  total: number
}

/**
 * Decided 15/12/2026 (owner): how often each agent works, day by day: a row per agent, a column per
 * day of the period up to today, each cell as dark as the agent's activities with customers plus their
 * comments and own notes that day (one hue, light to dark; an empty cell is a day with nothing). The most active
 * first, so idle rows sink. Built from the R2 rows on the page (`day:`, `commentDay:` and `noteDay:` values), so it
 * follows the viewer's scope (RPT-3) and agrees with the table. A hover shows the day's numbers.
 */
export function ActivityHeatmap({ rows, from, to, today }: { rows: readonly ReportRow[]; from: string; to: string; today: string }) {
  const days = daysBetween(from, to < today ? to : today)
  const [hover, setHover] = useState<{ row: number; day: number; x: number; y: number } | null>(null)
  const agents: HeatRow[] = rows
    .filter((row) => row.kind === 'agent')
    .map((row) => {
      const activities = days.map((day) => row.values[`day:${day}`] ?? 0)
      const comments = days.map((day) => row.values[`commentDay:${day}`] ?? 0)
      // Decided 16/12/2026 (owner): the agent's own notes count too
      const notes = days.map((day) => row.values[`noteDay:${day}`] ?? 0)
      const total = [...activities, ...comments, ...notes].reduce((sum, n) => sum + n, 0)
      return { key: row.key, name: row.name ?? row.agentCode ?? '', activities, comments, notes, total }
    })
    .sort((a, b) => b.total - a.total || a.name.localeCompare(b.name, 'vi'))
  const max = Math.max(0, ...agents.flatMap((row) => row.activities.map((n, index) => n + row.comments[index] + row.notes[index])))
  const nameWidth = fitColumn(agents.map((row) => row.name), { min: 140, max: 240 })

  if (days.length === 0 || agents.length === 0) return <EmptyState>{t('reports.heatmap.empty')}</EmptyState>

  // One listener for the whole grid: the cell under the pointer carries its row and day
  const onPointer = (event: PointerEvent<HTMLDivElement>) => {
    const cell = (event.target as HTMLElement).closest<HTMLElement>('[data-cell]')
    if (!cell) return setHover(null)
    const rect = cell.getBoundingClientRect()
    setHover({ row: Number(cell.dataset.row), day: Number(cell.dataset.day), x: rect.left + rect.width / 2, y: rect.top })
  }
  // Decided 15/12/2026 (owner): the days share the frame's width; past MIN_DAY each the grid scrolls
  const grid = {
    gridTemplateColumns: `${nameWidth}px 56px repeat(${days.length}, minmax(${MIN_DAY}px, 1fr))`,
    minWidth: nameWidth + 56 + days.length * MIN_DAY + (days.length + 1) * GAP + 8,
  }
  const hovered = hover ? agents[hover.row] : null

  return (
    <section aria-labelledby="activity-heatmap" className="flex min-h-0 flex-1 flex-col">
      <div className="flex flex-none flex-wrap items-end justify-between gap-2 pb-3">
        <div className="min-w-0">
          <h2 id="activity-heatmap" className="text-subhead text-ink">
            {t('reports.heatmap.title')}
          </h2>
          <p className="mt-1 text-caption text-ink-meta">{t('reports.heatmap.note')}</p>
        </div>
        {/* The scale: one hue from few to many; an empty cell is a day with nothing */}
        <div className="flex items-center gap-1.5 text-caption text-ink-meta" aria-hidden>
          <span>{t('reports.heatmap.less')}</span>
          {LEVEL_MIX.map((_, level) => (
            <span key={level} className="size-3.5 rounded-sm border border-band bg-ink/4" style={levelStyle(level)} />
          ))}
          <span>{t('reports.heatmap.more', { max })}</span>
        </div>
      </div>
      <div className="min-h-0 flex-1 overflow-auto rounded-md border border-band" onPointerOver={onPointer} onPointerLeave={() => setHover(null)}>
        <div role="table" aria-label={t('reports.heatmap.title')} className="grid w-full gap-0.5 bg-canvas p-1 text-caption" style={grid}>
          <div role="row" className="contents">
            <span role="columnheader" className="sticky top-0 left-0 z-20 bg-canvas px-2 py-1 font-medium text-ink">
              {t('reports.agent')}
            </span>
            <span role="columnheader" className="sticky top-0 z-10 bg-canvas py-1 pr-2 text-right font-medium text-ink">
              {t('reports.heatmap.total')}
            </span>
            {days.map((day, index) => (
              <span
                role="columnheader"
                key={day}
                aria-label={showDay(day)}
                // A column that names its month sits above the next ones, so the name can run over them
                className={`sticky top-0 flex flex-col items-center bg-canvas py-1 leading-tight tabular-nums ${day.endsWith('-01') || index === 0 ? 'z-[15]' : 'z-10'} ${weekdayOf(day) === 'sun' ? 'text-ink-meta' : 'text-ink-body'}`}
              >
                {/* The month names its first day and the first column, running over the empty cells to its right */}
                <span className="h-4 self-start overflow-visible text-[11px] font-medium whitespace-nowrap text-ink">
                  {day.endsWith('-01') || index === 0 ? t('reports.heatmap.month', { month: Number(day.slice(5, 7)), year: day.slice(0, 4) }) : ''}
                </span>
                <span className="text-[11px] text-ink-meta">{t(`reports.heatmap.weekday.${weekdayOf(day)}` as MessageKey)}</span>
                <span className={`text-[12px] ${day.endsWith('-01') ? 'font-medium text-ink' : ''}`}>{Number(day.slice(8, 10))}</span>
              </span>
            ))}
          </div>
          {agents.map((row, rowIndex) => (
            <div role="row" key={row.key} className="contents">
              <span role="rowheader" className="sticky left-0 z-10 flex items-center bg-canvas px-2 whitespace-nowrap text-ink">
                {row.name}
              </span>
              <span role="cell" className={`flex items-center justify-end pr-2 tabular-nums ${row.total === 0 ? 'text-ink-meta' : 'text-ink'}`}>
                {row.total}
              </span>
              {days.map((day, dayIndex) => {
                const value = row.activities[dayIndex] + row.comments[dayIndex] + row.notes[dayIndex]
                const level = heatLevel(value, max)
                return (
                  <span
                    role="cell"
                    key={day}
                    data-cell
                    data-row={rowIndex}
                    data-day={dayIndex}
                    aria-label={t('reports.heatmap.cell', { name: row.name, day: showDay(day), activities: row.activities[dayIndex], comments: row.comments[dayIndex], notes: row.notes[dayIndex] })}
                    className={`rounded-sm ${level === 0 ? 'bg-ink/4' : ''} ${hover?.row === rowIndex && hover.day === dayIndex ? 'outline-2 outline-ink' : ''}`}
                    style={{ height: CELL, ...levelStyle(level) }}
                  />
                )
              })}
            </div>
          ))}
        </div>
      </div>
      {hover && hovered && (
        <div
          role="tooltip"
          className="pointer-events-none fixed z-50 -translate-x-1/2 -translate-y-full rounded-md border border-band bg-canvas px-3 py-2 text-caption text-ink-body"
          style={{ left: hover.x, top: hover.y - 6 }}
        >
          <span className="block font-medium text-ink">{hovered.name}</span>
          <span className="block text-ink-meta">
            {t(`reports.heatmap.weekdayLong.${weekdayOf(days[hover.day])}` as MessageKey)} {showDay(days[hover.day])}
          </span>
          <span className="block tabular-nums">{t('reports.heatmap.activities', { n: hovered.activities[hover.day] })}</span>
          <span className="block tabular-nums">{t('reports.heatmap.comments', { n: hovered.comments[hover.day] })}</span>
          <span className="block tabular-nums">{t('reports.heatmap.notes', { n: hovered.notes[hover.day] })}</span>
        </div>
      )}
    </section>
  )
}
