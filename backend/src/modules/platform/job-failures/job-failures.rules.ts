/**
 * Section 8.2: whether a job that failed for good can be run again from the Platform Admin's
 * console, and how its last retry turned out. Pure: the caller passes the clock and how long
 * Redis keeps a failed job.
 */

/** What a retry decision needs of a `job_failures` row. */
export interface RetryFacts {
  queue: string;
  scheduled: boolean;
  tenantId: string | null;
  /** Whether this release still has the queue the job was on. */
  queueKnown: boolean;
  lastFailedAt: Date;
  retryStatus: 'PENDING' | 'RETRIED' | 'GONE' | null;
  retriedAt: Date | null;
}

/**
 * Queues whose failed jobs are never retried from the console. A batched import whose job failed for
 * good is closed at once as `import_interrupted` (`StalledImportsJob.closeFailed`), so its job would
 * only fail again; the uploader sends the file again instead (decided 03/12/2026).
 */
const NOT_RETRYABLE_QUEUES: ReadonlySet<string> = new Set(['imports']);

/** Why a retry is refused; each value is the API error code it is answered with (409). */
export type RetryRefusal =
  | 'job_scheduled_round'
  | 'job_gone'
  | 'job_not_retryable'
  | 'job_already_retried';

/** Where the last retry stands; FAILED_AGAIN when the job failed for good again after it. */
export type RetryState = 'PENDING' | 'RETRIED' | 'GONE' | 'FAILED_AGAIN';

/** The state of the last retry asked for, or null when none was. */
export function retryState(
  facts: Pick<RetryFacts, 'lastFailedAt' | 'retryStatus' | 'retriedAt'>,
): RetryState | null {
  if (!facts.retryStatus) return null;
  // A job of the same id failing for good after the worker settled the retry
  if (
    facts.retryStatus !== 'PENDING' &&
    facts.retriedAt &&
    facts.lastFailedAt > facts.retriedAt
  )
    return 'FAILED_AGAIN';
  return facts.retryStatus;
}

/**
 * Null when the job may be run again now. A scheduler's round is never retried: the row stands for
 * every round, and the next one runs anyway. Only jobs a request added through the outbox carry a
 * GA, and the retry request is an outbox row of that GA, so a job without one is not retryable.
 * Redis keeps a failed job `keptMs` (7 days; fewer when a queue passes 1,000 failures, which the
 * worker then reports as GONE). One retry at a time, and once the job ran again it waits until it
 * fails again.
 */
export function retryRefusal(
  facts: RetryFacts,
  now: Date,
  keptMs: number,
): RetryRefusal | null {
  if (facts.scheduled) return 'job_scheduled_round';
  if (
    !facts.queueKnown ||
    !facts.tenantId ||
    NOT_RETRYABLE_QUEUES.has(facts.queue)
  )
    return 'job_not_retryable';
  const state = retryState(facts);
  if (state === 'PENDING' || state === 'RETRIED') return 'job_already_retried';
  if (state === 'GONE') return 'job_gone';
  if (now.getTime() - facts.lastFailedAt.getTime() > keptMs) return 'job_gone';
  return null;
}
