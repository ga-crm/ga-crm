/**
 * Decided 17/12/2026 (owner): "Lead chưa phân công", the leads nobody works, by why. Each lead sits
 * in one group: a customer who filled the form again comes first, then why their agent let them go;
 * a lead nobody ever held is new. Leads still held by people who have left are counted here too, and
 * `ALL` is every group together.
 */
export const LEAD_POOLS = [
  'ALL',
  'NEW',
  'DROPPED',
  'IDLE',
  'NOT_INTERESTED',
  'REREGISTERED',
  'DEPARTED',
] as const;
export type LeadPool = (typeof LEAD_POOLS)[number];

/**
 * Decided 17/12/2026 (owner): a count of the "Báo cáo lead" sheet opens its leads, so the lead list
 * filters by the sheet's own columns (lead-tracking.queries.ts). Interests, care statuses and sources
 * use the list's `interest`, `care` and `source`.
 */
export const TRACKING_METRICS = [
  'newToday',
  'newThisWeek',
  'newThisMonth',
  'contacted',
  'lateContact',
  'caringPotential',
  'otherSource',
] as const;
export type TrackingMetric = (typeof TRACKING_METRICS)[number];
