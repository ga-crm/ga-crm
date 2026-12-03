/**
 * Section 8.2: what is kept of a job whose last attempt failed, worked out without I/O so it can be
 * tested on its own. Nothing of the job's data is kept but the GA's id, and the error message is
 * cut down so a value that slipped into it (a phone number in a constraint message, a name in a
 * thrown text) does not end up in `job_failures`.
 */

/** The part of a BullMQ job the record needs. */
export interface FailedJobInfo {
  id?: string;
  name: string;
  data?: unknown;
  attemptsMade: number;
  /** Set on a job a Job Scheduler made: the scheduler's id. */
  repeatJobKey?: string;
  /** Set by BullMQ once the job is in the failed set, i.e. no attempt is left. */
  finishedOn?: number;
}

/** One row of `job_failures`, before it is written. */
export interface JobFailure {
  queue: string;
  jobName: string;
  jobId: string;
  scheduled: boolean;
  tenantId: string | null;
  attempts: number;
  errorClass: string;
  errorCode: string | null;
  message: string;
}

/** Where a retry asked for from the console stands (section 8.2). */
export type RetryStatus = 'PENDING' | 'RETRIED' | 'GONE';

/** A `job_failures` row as the Platform Admin's console reads it. */
export interface JobFailureRow {
  /** bigint as text */
  id: string;
  queue: string;
  jobName: string;
  jobId: string;
  scheduled: boolean;
  tenantId: string | null;
  attempts: number;
  failures: number;
  errorClass: string;
  errorCode: string | null;
  message: string;
  firstFailedAt: Date;
  lastFailedAt: Date;
  retryStatus: RetryStatus | null;
  retryRequestedAt: Date | null;
  retriedAt: Date | null;
}

const MESSAGE_MAX = 300;
const NAME_MAX = 100;
const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi;
const IS_UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const CODE = /^[A-Za-z0-9_.-]{1,64}$/;

/**
 * Whether BullMQ gave up on the job: it reached the failed set (its last attempt, or an
 * UnrecoverableError) rather than going back to wait for another try.
 */
export function isFinalFailure(
  job: Pick<FailedJobInfo, 'finishedOn'>,
): boolean {
  return typeof job.finishedOn === 'number';
}

/**
 * Removes what may be a value from an error message: quoted text, words with letters outside
 * ASCII (code writes its messages in English, so a Vietnamese word comes from data, such as a
 * name), e-mail addresses and runs of six digits or more (phone, ID card and account numbers).
 * Ids (UUIDs) stay, since jobs carry ids and they say which record failed. Cut to 300 characters.
 * A name written without diacritics outside quotes cannot be told from code text: messages must
 * carry ids, never values (section 8.2).
 */
export function redactMessage(text: string): string {
  const redact = (part: string) =>
    part
      .replace(/"[^"]*"|'[^']*'|“[^”]*”/g, '"_"')
      .replace(/\S*[^\x00-\x7F]\S*(?:\s+\S*[^\x00-\x7F]\S*)*/g, '<text>')
      .replace(/"_"/g, '"…"')
      .replace(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g, '<email>')
      .replace(/\+?\d[\d .-]{4,}\d/g, (digits) =>
        digits.replace(/\D/g, '').length >= 6 ? '<number>' : digits,
      );
  const ids = text.match(UUID) ?? [];
  const parts = text.split(UUID).map(redact);
  const joined = parts
    .map((part, index) => part + (ids[index] ?? ''))
    .join('')
    .replace(/\s+/g, ' ')
    .trim();
  return joined.length > MESSAGE_MAX
    ? `${joined.slice(0, MESSAGE_MAX - 1)}…`
    : joined || '(no message)';
}

/** The class of the error and its code when it has a short one (SQLSTATE, ECONNREFUSED...). */
function errorKind(error: unknown): {
  errorClass: string;
  errorCode: string | null;
} {
  if (!(error instanceof Error))
    return { errorClass: typeof error, errorCode: null };
  const driver = (error as { driverError?: { code?: unknown } }).driverError;
  const code = (error as { code?: unknown }).code ?? driver?.code;
  return {
    errorClass: (error.name || error.constructor.name).slice(0, NAME_MAX),
    errorCode: typeof code === 'string' && CODE.test(code) ? code : null,
  };
}

/** The row a job that failed for good leaves; `null` when BullMQ will try it again. */
export function jobFailureOf(
  queue: string,
  job: FailedJobInfo,
  error: unknown,
): JobFailure | null {
  if (!isFinalFailure(job)) return null;
  const tenantId = (job.data as { tenantId?: unknown } | undefined)?.tenantId;
  return {
    queue,
    jobName: job.name.slice(0, NAME_MAX),
    // A scheduler's rounds share one row, so a round failing every minute stays one row
    jobId: job.repeatJobKey ?? job.id ?? '(none)',
    scheduled: job.repeatJobKey !== undefined,
    tenantId:
      typeof tenantId === 'string' && IS_UUID.test(tenantId) ? tenantId : null,
    attempts: job.attemptsMade,
    ...errorKind(error),
    message: redactMessage(
      error instanceof Error ? error.message : String(error),
    ),
  };
}
