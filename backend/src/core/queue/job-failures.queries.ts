import type { EntityManager } from 'typeorm';
import { rowsOf } from '../persistence/sql.js';
import type {
  JobFailure,
  JobFailureRow,
  RetryStatus,
} from './job-failures.js';

/**
 * Section 8.2: records a job that failed for good. The same job failing for good again (a
 * scheduler's next round, a job run again by hand) updates its row and counts the failure.
 * `db` is the platform connection: `job_failures` has no tenant.
 */
export async function recordJobFailure(
  db: EntityManager,
  failure: JobFailure,
  at: Date,
): Promise<void> {
  await db.query(
    `INSERT INTO job_failures
       (queue, job_name, job_id, scheduled, tenant_id, attempts, error_class, error_code, message,
        first_failed_at, last_failed_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $10)
     ON CONFLICT (queue, job_id) DO UPDATE SET
       job_name = EXCLUDED.job_name,
       tenant_id = EXCLUDED.tenant_id,
       attempts = EXCLUDED.attempts,
       failures = job_failures.failures + 1,
       error_class = EXCLUDED.error_class,
       error_code = EXCLUDED.error_code,
       message = EXCLUDED.message,
       last_failed_at = EXCLUDED.last_failed_at`,
    [
      failure.queue,
      failure.jobName,
      failure.jobId,
      failure.scheduled,
      failure.tenantId,
      failure.attempts,
      failure.errorClass,
      failure.errorCode,
      failure.message,
      at,
    ],
  );
}

const ROW_COLUMNS = `id::text AS id, queue, job_name AS "jobName", job_id AS "jobId", scheduled,
  tenant_id AS "tenantId", attempts, failures, error_class AS "errorClass", error_code AS "errorCode",
  message, first_failed_at AS "firstFailedAt", last_failed_at AS "lastFailedAt",
  retry_status AS "retryStatus", retry_requested_at AS "retryRequestedAt", retried_at AS "retriedAt"`;

/** One page of failures, the latest first, optionally of one queue. */
export async function jobFailurePage(
  db: EntityManager,
  filter: { queue?: string; limit: number; offset: number },
): Promise<{ rows: JobFailureRow[]; total: number }> {
  const queue = filter.queue ?? null;
  const rows = await rowsOf<JobFailureRow>(
    db,
    `SELECT ${ROW_COLUMNS} FROM job_failures
      WHERE ($1::text IS NULL OR queue = $1)
      ORDER BY last_failed_at DESC, id DESC
      LIMIT $2 OFFSET $3`,
    [queue, filter.limit, filter.offset],
  );
  const [{ total }] = await rowsOf<{ total: string }>(
    db,
    `SELECT count(*) AS total FROM job_failures WHERE ($1::text IS NULL OR queue = $1)`,
    [queue],
  );
  return { rows, total: Number(total) };
}

/** One failure, locked until the transaction ends so two retry requests queue up. */
export async function lockJobFailure(
  db: EntityManager,
  id: string,
): Promise<JobFailureRow | undefined> {
  const [row] = await rowsOf<JobFailureRow>(
    db,
    `SELECT ${ROW_COLUMNS} FROM job_failures WHERE id = $1 FOR UPDATE`,
    [id],
  );
  return row;
}

/** Marks a retry as asked for; the worker settles it (`settleRetry`). */
export async function markRetryRequested(
  db: EntityManager,
  id: string,
  at: Date,
): Promise<void> {
  await db.query(
    `UPDATE job_failures
        SET retry_status = 'PENDING', retry_requested_at = $2, retried_at = NULL
      WHERE id = $1`,
    [id, at],
  );
}

/**
 * The job a retry request is about, when that request is still the one waiting: a request handled
 * already, or replaced by a later one, gives nothing, so a job run twice retries once.
 */
export async function pendingRetry(
  db: EntityManager,
  id: string,
  requestedAt: Date,
): Promise<{ queue: string; jobId: string } | undefined> {
  const [row] = await rowsOf<{ queue: string; jobId: string }>(
    db,
    `SELECT queue, job_id AS "jobId" FROM job_failures
      WHERE id = $1 AND retry_status = 'PENDING' AND retry_requested_at = $2`,
    [id, requestedAt],
  );
  return row;
}

/** Records what the worker did with a retry request; a request no longer waiting is left alone. */
export async function settleRetry(
  db: EntityManager,
  id: string,
  requestedAt: Date,
  status: Exclude<RetryStatus, 'PENDING'>,
  at: Date,
): Promise<void> {
  await db.query(
    `UPDATE job_failures SET retry_status = $3, retried_at = $4
      WHERE id = $1 AND retry_status = 'PENDING' AND retry_requested_at = $2`,
    [id, requestedAt, status, at],
  );
}
