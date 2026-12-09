/** One value of a list every GA starts with. */
export interface DefaultOption {
  code: string;
  label: string;
  isOpportunity?: boolean;
  isFinal?: boolean;
}

/** OPT-2: every GA starts with the codes that the pipeline, reports and imports understand. */
export const DEFAULTS: Record<
  'interest' | 'care_status',
  readonly DefaultOption[]
> = {
  interest: [
    { code: 'NOT_REACHED', label: 'Chưa nghe máy' },
    { code: 'UNDETERMINED', label: 'Chưa xác định' },
    { code: 'NOT_INTERESTED', label: 'Không quan tâm', isFinal: true },
    {
      code: 'LIFE',
      label: 'Quan tâm nhân thọ',
      isOpportunity: true,
      isFinal: true,
    },
    {
      code: 'HEALTH_CARD',
      label: 'Quan tâm thẻ rời',
      isOpportunity: true,
      isFinal: true,
    },
  ],
  care_status: [
    { code: 'CARING', label: 'Đang chăm sóc' },
    { code: 'WON', label: 'Đã chốt' },
    { code: 'DROPPED', label: 'Chốt xịt' },
    { code: 'NOT_INTERESTED', label: 'Không quan tâm' },
  ],
};

/**
 * Decided 09/12/2026 (owner): the sources every GA starts with. Not built in: the GA director and
 * Admin rename, hide or remove them like any source of their own.
 */
export const DEFAULT_SOURCES = ['KH hội thảo', 'KH thị trường'] as const;

/** Open question D: at most this many values in one "add many". */
export const MAX_BULK_OPTIONS = 200;

/** OPT-3: the longest label a catalogue value may have. */
export const SOURCE_LABEL_MAX = 60;
