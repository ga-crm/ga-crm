import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * G7 stage 5 (docs/thiet-ke-he-thong.md sections 8.2 and 13.1): a BullMQ job whose last attempt
 * failed leaves one row here, for every queue, so a failure outlives the failed-job list Redis
 * keeps for a week and a Platform Admin can see it. No personal data: the queue, the job's name
 * and id, the GA it worked for when it carried one, how many attempts it made, the error's class
 * and code, and a short message with quoted values, e-mail addresses and long numbers removed.
 * Not tenant data: written and read by crm_platform only.
 */
export class JobFailures1766678400000 implements MigrationInterface {
  name = 'JobFailures1766678400000';

  async up(db: QueryRunner): Promise<void> {
    await db.query(`
      CREATE TABLE job_failures (
        id              bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
        queue           text NOT NULL,
        job_name        text NOT NULL,
        -- The BullMQ job id; for a scheduler's round, the scheduler's id (one row per round)
        job_id          text NOT NULL,
        scheduled       boolean NOT NULL DEFAULT false,
        -- The GA the job worked for, when its data named one (outbox jobs); never shown to a GA
        tenant_id       uuid,
        attempts        integer NOT NULL,
        -- How many times this job id failed for good (a scheduler's round, a job run again)
        failures        integer NOT NULL DEFAULT 1,
        error_class     text NOT NULL,
        error_code      text,
        message         text NOT NULL,
        first_failed_at timestamptz NOT NULL DEFAULT now(),
        last_failed_at  timestamptz NOT NULL DEFAULT now(),
        UNIQUE (queue, job_id)
      );
      CREATE INDEX job_failures_last_idx ON job_failures (last_failed_at DESC);
      -- No policy: crm_app sees nothing, and crm_platform bypasses row-level security
      ALTER TABLE job_failures ENABLE ROW LEVEL SECURITY;
      ALTER TABLE job_failures FORCE ROW LEVEL SECURITY;
      GRANT SELECT, INSERT, UPDATE, DELETE ON job_failures TO crm_platform;
    `);
  }

  async down(db: QueryRunner): Promise<void> {
    await db.query(`DROP TABLE job_failures`);
  }
}
