/**
 * NTF-3: the quiet hours of a GA, part of its settings (section 5.2). Pure functions, so the
 * settings screen, the scheduler and the tests share them.
 */

const VN_OFFSET_MS = 7 * 3_600_000;

/** `HH:mm` → minutes after midnight; anything else → null. */
export function minutesOfDay(value: unknown): number | null {
  if (typeof value !== 'string') return null;
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(value);
  return match ? Number(match[1]) * 60 + Number(match[2]) : null;
}

/** Minutes after midnight in Vietnam (DATA-2). */
export const vietnamMinutes = (at: Date): number => {
  const shifted = new Date(at.getTime() + VN_OFFSET_MS);
  return shifted.getUTCHours() * 60 + shifted.getUTCMinutes();
};

export interface QuietHours {
  from: string;
  to: string;
}

/** NTF-3: the tenant default is 21:00 to 07:30 Vietnam time. */
export const DEFAULT_QUIET_HOURS: QuietHours = { from: '21:00', to: '07:30' };

export function quietHoursOf(value: unknown): QuietHours {
  const raw = (value ?? {}) as Partial<QuietHours>;
  return minutesOfDay(raw.from) !== null && minutesOfDay(raw.to) !== null
    ? { from: raw.from!, to: raw.to! }
    : DEFAULT_QUIET_HOURS;
}

/** NTF-3: whether an instant falls inside quiet hours, which may run past midnight. */
export function inQuietHours(at: Date, quiet: QuietHours): boolean {
  const now = vietnamMinutes(at);
  const from = minutesOfDay(quiet.from)!;
  const to = minutesOfDay(quiet.to)!;
  if (from === to) return false;
  return from < to ? now >= from && now < to : now >= from || now < to;
}

/**
 * The morning round (overdue tasks, the line's overdue leads, new care signals) runs once a day,
 * as soon as the GA's quiet hours end.
 */
export const morningRoundDue = (at: Date, quiet: QuietHours): boolean =>
  !inQuietHours(at, quiet) && vietnamMinutes(at) >= minutesOfDay(quiet.to)!;
