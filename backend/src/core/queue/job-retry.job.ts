import { Injectable, Logger, type OnModuleInit } from '@nestjs/common';
import { OutboxTopics } from '../outbox/outbox-topics.service.js';
import { PlatformDb } from '../tenancy/platform-db.js';
import { pendingRetry, settleRetry } from './job-failures.queries.js';
import { JOB_RETRY_REQUESTED } from './job-retry.js';
import type { JobRetryRequested } from './job-retry.js';
import { QueueService } from './queue.service.js';
import type { RetryOutcome } from './queue.service.js';

/**
 * Section 8.2: the worker's side of a retry asked for from the Platform Admin's console. The relay
 * hands it the outbox row on `maintenance`; it retries the BullMQ job and records the outcome on
 * the `job_failures` row (RETRIED, or GONE when Redis no longer holds the job). Idempotent: a
 * request already settled, or replaced by a later one, does nothing, and retrying a job that is
 * back in its queue counts as done. Redis is asked outside any transaction (section 5.4).
 */
@Injectable()
export class JobRetryJob implements OnModuleInit {
  private readonly logger = new Logger(JobRetryJob.name);

  constructor(
    private readonly topics: OutboxTopics,
    private readonly queues: QueueService,
    private readonly platformDb: PlatformDb,
  ) {}

  onModuleInit(): void {
    this.topics.consume(JOB_RETRY_REQUESTED, 'maintenance', (message) =>
      this.run(message.payload as unknown as JobRetryRequested),
    );
  }

  /** Returns what was done, or null when the request was no longer waiting. */
  async run(
    request: JobRetryRequested,
    now = () => new Date(),
  ): Promise<RetryOutcome | null> {
    const requestedAt = new Date(request.requestedAt);
    const job = await this.platformDb.run('job-failures', (db) =>
      pendingRetry(db, request.failureId, requestedAt),
    );
    if (!job) return null;
    const outcome = await this.queues.retryFailed(job.queue, job.jobId);
    await this.platformDb.run('job-failures', (db) =>
      settleRetry(db, request.failureId, requestedAt, outcome, now()),
    );
    this.logger.log(
      `Job ${job.queue}/${job.jobId} retry asked from the console: ${outcome}`,
    );
    return outcome;
  }
}
