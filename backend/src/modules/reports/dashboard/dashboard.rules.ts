import { DAY_MS, PIPELINE_STAGES } from '../shared/report.constants.js';
import { vietnamDay } from '../shared/report-period.rules.js';

type DayCounts = { created: number; contacted: number; won: number };

/** Every pipeline stage in order, with its open leads and their value (none when absent). */
export function pipelineByStage(
  stages: readonly { stage: string; count: number; value: string }[],
) {
  const byStage = new Map(stages.map((row) => [row.stage, row]));
  return PIPELINE_STAGES.map((stage) => ({
    stage,
    count: byStage.get(stage)?.count ?? 0,
    valueVnd: Number(byStage.get(stage)?.value ?? 0),
  }));
}

/**
 * RPT-8: one point per Vietnam day of the period, and the same figures for the period just before
 * of the same length. The open figures are taken at the end of each day, worked back from now by
 * undoing the stage moves of the later days.
 */
export function dailyFigures(input: {
  days: number;
  /** The start of the period before. */
  prevStart: Date;
  counted: ReadonlyMap<string, DayCounts>;
  moved: ReadonlyMap<string, { leads: number; value: number }>;
  openNow: number;
  valueNow: number;
}) {
  const { days, prevStart, counted, moved, openNow, valueNow } = input;
  // Days of both periods, oldest first; the open figures are taken at the end of each day
  const allDays: string[] = [];
  for (let at = 0; at < days * 2; at++)
    allDays.push(
      vietnamDay(new Date(prevStart.getTime() + at * DAY_MS + 12 * 3_600_000)),
    );
  let open = openNow;
  let value = valueNow;
  const endOf = new Map<string, { open: number; value: number }>();
  for (const day of [...allDays].reverse()) {
    endOf.set(day, { open, value });
    open -= moved.get(day)?.leads ?? 0;
    value -= moved.get(day)?.value ?? 0;
  }
  const daily = allDays.slice(days).map((day) => ({
    day,
    created: counted.get(day)?.created ?? 0,
    contacted: counted.get(day)?.contacted ?? 0,
    won: counted.get(day)?.won ?? 0,
    open: endOf.get(day)!.open,
    valueVnd: endOf.get(day)!.value,
  }));
  const before = allDays.slice(0, days);
  const sumBefore = (field: 'created' | 'contacted' | 'won') =>
    before.reduce((sum, day) => sum + (counted.get(day)?.[field] ?? 0), 0);
  const atStart = endOf.get(before[before.length - 1])!;
  const previous = {
    openLeads: atStart.open,
    pipelineValueVnd: atStart.value,
    newLeads: sumBefore('created'),
    contacted: sumBefore('contacted'),
    won: sumBefore('won'),
  };
  return { daily, previous };
}
