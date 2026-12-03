import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Section 8.2 (G7 stage 5 follow-up): a Platform Admin runs a job that failed for good again from
 * the console. The API never talks to the queue Redis, so the request leaves an outbox row and the
 * worker retries the BullMQ job; these columns say where that stands, for the console to show:
 * PENDING until the worker has acted, then RETRIED (the job is back in its queue) or GONE (Redis
 * no longer holds the job: failed jobs are kept 7 days / 1,000 per queue). A job that fails again
 * after a retry updates its row as before, so `last_failed_at > retried_at` reads "failed again".
 */
export class JobFailureRetries1766764800000 implements MigrationInterface {
  name = 'JobFailureRetries1766764800000';

  async up(db: QueryRunner): Promise<void> {
    await db.query(`
      ALTER TABLE job_failures
        ADD COLUMN retry_status       text CHECK (retry_status IN ('PENDING', 'RETRIED', 'GONE')),
        ADD COLUMN retry_requested_at timestamptz,
        ADD COLUMN retried_at         timestamptz;
    `);
  }

  async down(db: QueryRunner): Promise<void> {
    await db.query(`
      ALTER TABLE job_failures
        DROP COLUMN retry_status,
        DROP COLUMN retry_requested_at,
        DROP COLUMN retried_at;
    `);
  }
}
