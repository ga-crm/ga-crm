import type { EntityManager } from 'typeorm';
import type { JobFailure } from './job-failures.js';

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
