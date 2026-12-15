import { phoneMatchKey } from '../../leads/leads.api.js';
import { vietnamDay } from '../shared/report-period.rules.js';
import type { Metrics } from '../shared/report-tree.rules.js';

/** R2: the columns, in the order of section 13.2. */
export const ACTIVITY_TYPES = [
  'CALL',
  'ZALO',
  'MEETING',
  'SEMINAR',
  'PROPOSAL',
  'SOCIAL_POST',
  'CHECKIN',
  'COACHING',
  'OTHER',
] as const;
/** R2: contacts with one person the same day count once, across and within sources. */
const ONCE_A_DAY = new Set(['CALL', 'ZALO', 'MEETING']);

/** R2: why an activity does not count. */
export type ActivityExclusion = 'duplicate' | 'status';

export interface CrmActivity {
  agentCode: string;
  type: string;
  occurredAt: Date;
  phone?: string | null;
}

export interface SuccessActivity {
  agentCode: string;
  activityType: string;
  callType?: string | null;
  activityDate: string;
  status: string;
  phoneKey?: string | null;
}

/**
 * R2: each activity with its report column, Vietnam day and whether it counts, in the order CRM
 * contacts then 07_Activities. Draft and rejected Success rows are left out; a Success call of type
 * "zalo" is ZALO. A call, Zalo or meeting with one person counts once a day, a CRM contact winning
 * over a Success row of the same person, type and day. The report's numbers and the list behind
 * them (decided 26/11/2026) come from this one function, so they always agree.
 */
export function classifyActivities<
  C extends CrmActivity,
  S extends SuccessActivity,
>(input: {
  crm: readonly C[];
  success: readonly S[];
}): (
  | {
      source: 'CRM';
      item: C;
      type: string;
      day: string;
      excluded: ActivityExclusion | null;
    }
  | {
      source: 'SUCCESS';
      item: S;
      type: string;
      day: string;
      excluded: ActivityExclusion | null;
    }
)[] {
  const seen = new Set<string>();
  const duplicate = (
    agentCode: string,
    type: string,
    day: string,
    phoneKey: string | null | undefined,
  ) => {
    if (!ONCE_A_DAY.has(type) || !phoneKey) return false;
    const key = `${agentCode}|${day}|${type}|${phoneKey}`;
    if (seen.has(key)) return true;
    seen.add(key);
    return false;
  };
  const crm = input.crm.map((item) => {
    const day = vietnamDay(item.occurredAt);
    const phoneKey = item.phone ? phoneMatchKey(item.phone) : null;
    return {
      source: 'CRM' as const,
      item,
      type: item.type,
      day,
      excluded: duplicate(item.agentCode, item.type, day, phoneKey)
        ? ('duplicate' as const)
        : null,
    };
  });
  const success = input.success.map((item) => {
    const type =
      item.activityType === 'CALL' &&
      item.callType?.trim().toLowerCase() === 'zalo'
        ? 'ZALO'
        : item.activityType;
    const excluded: ActivityExclusion | null =
      item.status === 'draft' || item.status === 'rejected'
        ? 'status'
        : duplicate(item.agentCode, type, item.activityDate, item.phoneKey)
          ? 'duplicate'
          : null;
    return {
      source: 'SUCCESS' as const,
      item,
      type,
      day: item.activityDate,
      excluded,
    };
  });
  return [...crm, ...success];
}

/**
 * R2: the counted activities per agent: one column per type, the total and each source. Decided
 * 15/12/2026 (owner): also per Vietnam day (`day:YYYY-MM-DD`), for the activity heatmap; the days
 * add up to the total.
 */
export function countActivities(input: {
  crm: readonly CrmActivity[];
  success: readonly SuccessActivity[];
}): Map<string, Metrics> {
  const result = new Map<string, Metrics>();
  for (const entry of classifyActivities(input)) {
    if (entry.excluded) continue;
    const row = result.get(entry.item.agentCode) ?? {};
    const source = entry.source === 'CRM' ? 'fromCrm' : 'fromSuccess';
    row[entry.type] = (row[entry.type] ?? 0) + 1;
    row.total = (row.total ?? 0) + 1;
    row[source] = (row[source] ?? 0) + 1;
    row[`day:${entry.day}`] = (row[`day:${entry.day}`] ?? 0) + 1;
    result.set(entry.item.agentCode, row);
  }
  return result;
}
