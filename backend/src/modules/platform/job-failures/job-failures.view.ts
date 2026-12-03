import type { JobFailureRow } from '../../../core/queue/job-failures.js';
import type { JobFailureDto, JobFailureTenantDto } from './job-failures.dto.js';
import { retryState } from './job-failures.rules.js';
import type { RetryRefusal } from './job-failures.rules.js';

/**
 * A `job_failures` row as the console shows it (section 8.2). The row holds no personal data; the
 * GA is named by its public name and code only.
 */
export function toJobFailureDto(
  row: JobFailureRow,
  tenant: JobFailureTenantDto | null,
  refusal: RetryRefusal | null,
): JobFailureDto {
  const state = retryState(row);
  return {
    id: row.id,
    queue: row.queue,
    jobName: row.jobName,
    jobId: row.jobId,
    scheduled: row.scheduled,
    tenant,
    attempts: row.attempts,
    failures: row.failures,
    errorClass: row.errorClass,
    errorCode: row.errorCode,
    message: row.message,
    firstFailedAt: row.firstFailedAt,
    lastFailedAt: row.lastFailedAt,
    canRetry: refusal === null,
    retryRefusal: refusal,
    retry:
      state && row.retryRequestedAt
        ? {
            status: state,
            requestedAt: row.retryRequestedAt,
            doneAt: row.retriedAt,
          }
        : null,
  };
}
