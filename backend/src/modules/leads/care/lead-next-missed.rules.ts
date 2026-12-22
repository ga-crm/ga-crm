import type { LeadStage } from '../shared/lead.rules.js';

/**
 * Decided 22/12/2026 (owner): "Quá hẹn chưa cập nhật", a lead being cared for whose promised day
 * ("Hẹn liên hệ tiếp", LEAD-31) is over with no care logged ("Ghi nhận chăm sóc") on that day or
 * since. Ticking the reminder task off does not count as care. Days are Vietnam days: the promise
 * holds until the end of its day, as rule 14 of the care log counts lateness.
 */

/** Nobody is owed a next contact at these stages (rule 12 of the care log). */
export const NO_NEXT_STAGES: readonly LeadStage[] = ['ISSUED', 'LOST'];
/** Care results that end the care: won, dropped, not interested. */
export const NO_NEXT_CARE: readonly string[] = [
  'WON',
  'DROPPED',
  'NOT_INTERESTED',
];

const VIETNAM_OFFSET_MS = 7 * 3_600_000;
const DAY_MS = 86_400_000;
const dayOf = (at: Date | number): number =>
  Math.floor((Number(at) + VIETNAM_OFFSET_MS) / DAY_MS);

/**
 * Whether a held lead missed its promised day. A lead given to its agent after that day is not
 * theirs to answer for. The same condition in SQL is in lead-next-missed.queries.ts.
 */
export function isNextMissed(
  lead: {
    assignedAgentCode?: string | null;
    assignedAt?: Date | null;
    lastContactAt?: Date | null;
    nextActionAt?: Date | null;
    careStatus?: string | null;
    stage: LeadStage;
  },
  now: number,
): boolean {
  if (!lead.assignedAgentCode || !lead.nextActionAt) return false;
  if (NO_NEXT_STAGES.includes(lead.stage)) return false;
  if (lead.careStatus && NO_NEXT_CARE.includes(lead.careStatus)) return false;
  const promised = dayOf(lead.nextActionAt);
  return (
    promised < dayOf(now) &&
    (!lead.lastContactAt || dayOf(lead.lastContactAt) < promised) &&
    (!lead.assignedAt || dayOf(lead.assignedAt) <= promised)
  );
}
