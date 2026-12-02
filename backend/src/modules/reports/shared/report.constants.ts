/** RPT-4 and RPT-8: one day, for periods and dates worked out in milliseconds. */
export const DAY_MS = 86_400_000;

/** RPT-4: a period longer than this is refused, so one request cannot scan years of data. */
export const MAX_DAYS = 400;

/**
 * LEAD-40: a lead in the bin is left out of every report, as the lists leave it out. An erased lead
 * (PDP-6) still counts: only its personal fields are gone.
 */
export const IN_USE = 'l.deleted_at IS NULL';

/** R5: the stages a lead is still being worked in; ISSUED and LOST have left the pipeline. */
export const PIPELINE_STAGES = [
  'NEW',
  'CONTACTED',
  'APPOINTMENT',
  'MET',
  'PROPOSAL',
  'SUBMITTED',
] as const;
