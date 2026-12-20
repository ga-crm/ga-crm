import type { LeadStage } from '../shared/lead.rules.js';

/**
 * Decided 17/12/2026 (owner): "Quá trình chăm sóc" replaces the lead's notes. Each time an agent
 * cares for a customer they say how, what came of it and when they will come back; the rules below
 * turn that into the lead's next contact and say whether it kept the promise before it.
 */

/** How the agent reached the customer. */
export const CARE_KINDS = ['CALL', 'ZALO', 'VIDEO', 'MEETING', 'SEMINAR'] as const;
export type CareKind = (typeof CARE_KINDS)[number];

/** What came of it. */
export const CARE_RESULTS = [
  'NO_ANSWER',
  'TALKED',
  'APPOINTMENT',
  'REFUSED',
] as const;
export type CareResult = (typeof CARE_RESULTS)[number];

/** When the agent will come back, as a day: the last day of the span (owner, 17/12/2026). */
export const NEXT_CONTACT = {
  TODAY: 0,
  TOMORROW: 1,
  DAYS_3: 3,
  WEEK_1: 7,
  WEEK_2: 14,
} as const;
export type NextContact = keyof typeof NEXT_CONTACT;
export const NEXT_CONTACT_CHOICES = Object.keys(NEXT_CONTACT) as NextContact[];

/** A care entry may be written up to 7 days after it happened, never ahead (rule 9). */
export const CARE_BACKDATE_DAYS = 7;
/** The author removes a mistaken entry within 15 minutes, and edits its text within 24 hours (rule 10). */
export const CARE_DELETE_MS = 15 * 60_000;
export const CARE_EDIT_MS = 24 * 3_600_000;
/** The hour a next contact falls due when no time is given: the reminder reaches the agent then. */
export const NEXT_CONTACT_HOUR = '08:00';

const DAY_MS = 86_400_000;
const VIETNAM_OFFSET = '+07:00';

/** A Vietnam calendar day, YYYY-MM-DD. */
export function vietnamDay(at: Date): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Ho_Chi_Minh',
  }).format(at);
}

function plusDays(day: string, days: number): string {
  return new Date(Date.parse(`${day}T00:00:00Z`) + days * DAY_MS)
    .toISOString()
    .slice(0, 10);
}

/** Rule 13: the due day of a choice, the last day of its span; a Sunday moves to Monday. */
export function dueDayOf(choice: NextContact, today: string): string {
  const day = plusDays(today, NEXT_CONTACT[choice]);
  return new Date(`${day}T00:00:00Z`).getUTCDay() === 0
    ? plusDays(day, 1)
    : day;
}

/** The moment the next contact falls due: that day at the time given, or at 08:00 (Vietnam). */
export function nextContactAt(day: string, time?: string): Date {
  return new Date(`${day}T${time ?? NEXT_CONTACT_HOUR}:00${VIETNAM_OFFSET}`);
}

/**
 * Rule 14: how many days after the promised day the care came, 0 when on or before it; null when
 * nothing was promised. Days are Vietnam days: the promise holds until the end of its day.
 */
export function lateDaysOf(promised: Date | null, occurredAt: Date): number | null {
  if (!promised) return null;
  const late =
    (Date.parse(`${vietnamDay(occurredAt)}T00:00:00Z`) -
      Date.parse(`${vietnamDay(promised)}T00:00:00Z`)) /
    DAY_MS;
  return Math.max(0, late);
}

/** Rule 12: a lead already issued or lost needs no next contact; a refusal needs none either. */
export function needsNextContact(result: CareResult, stage: LeadStage): boolean {
  return result !== 'REFUSED' && stage !== 'ISSUED' && stage !== 'LOST';
}

/**
 * Rule 11: what a result changes on the lead. No answer marks the interest only when none is set;
 * an appointment moves the lead to "Đã hẹn gặp"; a refusal marks it not interested and the lead
 * stays with its agent (decided 20/12/2026: only "Chốt xịt" sends a lead to the pool). Talking
 * changes nothing by itself. The care form says these changes (`careEffectOf` in frontend/src/lib/care.ts).
 */
export function leadChangesOf(
  result: CareResult,
  lead: { interest: string | null; stage: LeadStage },
): { interest?: string; stage?: LeadStage } {
  if (result === 'NO_ANSWER')
    return lead.interest ? {} : { interest: 'NOT_REACHED' };
  if (result === 'APPOINTMENT')
    return lead.stage === 'APPOINTMENT' || !beforeAppointment(lead.stage)
      ? {}
      : { stage: 'APPOINTMENT' };
  if (result === 'REFUSED') return { interest: 'NOT_INTERESTED' };
  return {};
}

/** An appointment moves the lead forward, never back from a proposal or a submitted file. */
function beforeAppointment(stage: LeadStage): boolean {
  return stage === 'NEW' || stage === 'CONTACTED';
}

/** Rule 9: written within 7 days after it happened, and not ahead of now. */
export function careTimeOk(occurredAt: Date, now: Date): boolean {
  const at = occurredAt.getTime();
  return at <= now.getTime() + 60_000 && at >= now.getTime() - CARE_BACKDATE_DAYS * DAY_MS;
}
