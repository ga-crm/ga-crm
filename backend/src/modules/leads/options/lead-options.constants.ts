/** One value of a list every GA starts with. */
export interface DefaultOption {
  code: string;
  label: string;
  isOpportunity?: boolean;
  /** Kept for old history only, hidden from the start. */
  hidden?: boolean;
  /** Decided 22/12/2026 (owner): care is logged at least this often, in days. */
  careEveryDays?: number;
}

/** OPT-2: every GA starts with the codes that the pipeline, reports and imports understand. */
export const DEFAULTS: Record<
  'interest' | 'care_status',
  readonly DefaultOption[]
> = {
  interest: [
    { code: 'NOT_REACHED', label: 'Chưa nghe máy' },
    { code: 'UNDETERMINED', label: 'Chưa xác định' },
    { code: 'NOT_INTERESTED', label: 'Không quan tâm' },
    {
      code: 'LIFE',
      label: 'Quan tâm nhân thọ',
      isOpportunity: true,
    },
    {
      code: 'HEALTH_CARD',
      label: 'Quan tâm thẻ rời',
      isOpportunity: true,
    },
  ],
  // Decided 20/12/2026 (owner): in this order; "Đang chăm sóc" gave way to its two levels
  care_status: [
    { code: 'NOT_INTERESTED', label: 'Không quan tâm' },
    { code: 'LOW_POTENTIAL', label: 'Tiềm năng thấp', careEveryDays: 30 },
    { code: 'HIGH_POTENTIAL', label: 'Tiềm năng cao', careEveryDays: 2 },
    { code: 'WON', label: 'Đã chốt' },
    { code: 'DROPPED', label: 'Chốt xịt' },
    // Its cadence covers the leads with no care result yet too (decided 22/12/2026, owner)
    {
      code: 'CARING',
      label: 'Đang chăm sóc',
      hidden: true,
      careEveryDays: 3,
    },
  ],
};

/**
 * Decided 09/12/2026 (owner): the sources every GA starts with. Not built in: the GA director and
 * Admin rename, hide or remove them like any source of their own.
 */
export const DEFAULT_SOURCES = ['KH hội thảo', 'KH thị trường'] as const;

/**
 * Decided 22/12/2026 (owner), replacing "Chưa rõ nguồn" of 25/11/2026: the source of a lead whose
 * file gives none, or one the GA does not list.
 */
export const UNDETERMINED_SOURCE = 'Chưa xác định';

/** Open question D: at most this many values in one "add many". */
export const MAX_BULK_OPTIONS = 200;

/** Decided 22/12/2026 (owner): the longest care cadence, in days. */
export const CARE_EVERY_MAX_DAYS = 365;
