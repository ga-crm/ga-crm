/** Decided 13/12/2026 (owner): the shapes of the "Theo dõi lead theo nhân viên" sheet. */

/** The counts of one agent's leads (`code` null: not assigned), before the catalogue names them. */
export interface TrackingTally {
  code: string | null;
  total: number;
  /** Decided 15/12/2026 (owner): received today and this week (from Monday), beside this month. */
  newToday: number;
  newThisWeek: number;
  newThisMonth: number;
  contacted: number;
  lateContact: number;
  /** Decided 22/12/2026 (owner): past the promised day with no care logged since. */
  nextMissed: number;
  interests: Map<string, number>;
  careStatuses: Map<string, number>;
  sources: Map<string, number>;
  /** Decided 30/12/2026 (owner): by the latest result its agent logged (CARE_RESULTS). */
  results: Map<string, number>;
}

/** One row of the sheet: an agent, nobody (`agentCode` null), or the whole GA (`total`). */
export interface LeadTrackingRow {
  agentCode: string | null;
  name: string | null;
  rank: string | null;
  /** Still on the tree and working: false for an agent who stopped but still holds leads. */
  working: boolean;
  total: number;
  /** Decided 15/12/2026 (owner): received today and this week (from Monday), beside this month. */
  newToday: number;
  newThisWeek: number;
  newThisMonth: number;
  contacted: number;
  lateContact: number;
  /** Decided 22/12/2026 (owner): past the promised day with no care logged since. */
  nextMissed: number;
  interests: Record<string, number>;
  careStatuses: Record<string, number>;
  sources: Record<string, number>;
  /** Decided 30/12/2026 (owner): by the latest result its agent logged (CARE_RESULTS). */
  results: Record<string, number>;
  /** "Khác": leads with no source, or one the catalogue no longer lists. */
  otherSource: number;
}

/** The first days the "new" counts start from, in Vietnam time (`trackingPeriods`). */
export interface TrackingPeriods {
  today: string;
  weekStart: string;
  monthStart: string;
}

/** A column of a group: a value of the GA's catalogue. */
export interface TrackingColumn {
  code: string;
  label: string;
}

/** A value of the GA's lead catalogue, as the sheet reads it (`LeadOption`). */
export interface CatalogueValue {
  kind: string;
  code: string;
  label: string;
  active: boolean;
  mergedInto: string | null;
}
