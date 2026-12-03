import type { EntityManager } from 'typeorm';
import { enqueue } from '../persistence/outbox.js';
import { markRetryRequested } from './job-failures.queries.js';
import type { JobFailureRow } from './job-failures.js';

/**
 * Section 8.2: the outbox topic of a retry asked for from the Platform Admin's console. The API
 * never talks to the queue Redis (G7 stages 1-3), so the request writes this row in its
 * transaction and the worker retries the BullMQ job (`JobRetryJob`).
 */
export const JOB_RETRY_REQUESTED = 'job.retry-requested';

/** What the outbox row carries: the failure's id and when the retry was asked for, nothing else. */
export interface JobRetryRequested {
  failureId: string;
  requestedAt: string;
}

/**
 * Asks the worker to run a failed job again, in the caller's (platform) transaction: marks the row
 * PENDING and leaves the outbox row. The outbox row belongs to the GA the job worked for, as every
 * outbox row has a GA; a failure without one cannot be retried this way (the caller checks).
 */
export async function requestJobRetry(
  db: EntityManager,
  failure: Pick<JobFailureRow, 'id' | 'tenantId'>,
  at: Date,
): Promise<void> {
  if (!failure.tenantId)
    throw new Error(`Job failure ${failure.id} names no GA; it cannot be retried`);
  await markRetryRequested(db, failure.id, at);
  const payload: JobRetryRequested = {
    failureId: failure.id,
    requestedAt: at.toISOString(),
  };
  await enqueue(db, {
    tenantId: failure.tenantId,
    topic: JOB_RETRY_REQUESTED,
    payload: { ...payload },
  });
}
