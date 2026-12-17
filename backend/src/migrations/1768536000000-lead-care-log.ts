import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Decided 17/12/2026 (owner): "Quá trình chăm sóc" replaces the lead's notes. Each care entry keeps
 * how the agent reached the customer (a video call is new), a fixed result, the day they promised to
 * come back, and how many days late it came after the promise before it (0 = on time, null when
 * there was none), so the GA director reads how each agent cares for their customers.
 */
export class LeadCareLog1768536000000 implements MigrationInterface {
  name = 'LeadCareLog1768536000000';

  async up(db: QueryRunner): Promise<void> {
    await db.query(`
      ALTER TABLE interactions DROP CONSTRAINT interactions_type_check;
      ALTER TABLE interactions ADD CONSTRAINT interactions_type_check
        CHECK (type IN ('NOTE', 'CALL', 'ZALO', 'VIDEO', 'MEETING', 'SEMINAR'));
      ALTER TABLE interactions
        ADD COLUMN result text CHECK (result IN ('NO_ANSWER', 'TALKED', 'APPOINTMENT', 'REFUSED')),
        ADD COLUMN next_on date,
        ADD COLUMN late_days integer CHECK (late_days >= 0);
    `);
  }

  async down(db: QueryRunner): Promise<void> {
    await db.query(`
      UPDATE interactions SET type = 'CALL' WHERE type = 'VIDEO';
      ALTER TABLE interactions DROP COLUMN result, DROP COLUMN next_on, DROP COLUMN late_days;
      ALTER TABLE interactions DROP CONSTRAINT interactions_type_check;
      ALTER TABLE interactions ADD CONSTRAINT interactions_type_check
        CHECK (type IN ('NOTE', 'CALL', 'ZALO', 'MEETING', 'SEMINAR'));
    `);
  }
}
