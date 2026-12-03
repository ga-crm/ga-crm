import { DAY_MS } from './report.constants.js';

const VN_OFFSET_MS = 7 * 3_600_000;

/** DATA-2: the Vietnam day of an instant, `YYYY-MM-DD`. */
export const vietnamDay = (at: Date): string =>
  new Date(at.getTime() + VN_OFFSET_MS).toISOString().slice(0, 10);

/**
 * RPT-8: from the start of the first day to the start of the day after the last, in Vietnam time,
 * so the last day of a month (December too) counts and the 1st of the next does not.
 */
export function vietnamRange(
  from: string,
  to: string,
): { start: Date; end: Date } {
  const start = new Date(`${from}T00:00:00+07:00`);
  const end = new Date(new Date(`${to}T00:00:00+07:00`).getTime() + DAY_MS);
  return { start, end };
}

/** RPT-4: this month in Vietnam, the default period. */
export function thisMonth(now: Date): { from: string; to: string } {
  const today = vietnamDay(now);
  const [year, month] = today.split('-').map(Number);
  const last = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const pad = (value: number) => String(value).padStart(2, '0');
  return {
    from: `${today.slice(0, 7)}-01`,
    to: `${year}-${pad(month)}-${pad(last)}`,
  };
}

/** R5: whole days a lead has been in its stage. */
export const daysSince = (since: Date, now: Date): number =>
  Math.max(0, Math.floor((now.getTime() - since.getTime()) / DAY_MS));
