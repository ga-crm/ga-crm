import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Decided 29/11/2026 (docs/decisions.md): supporters of a lead go through requests too. Whoever works
 * a lead asks for a supporter (SUPPORT, with what they need in `reason`), which the GA director or
 * Admin answers by picking someone; a supporter asks the director to stop (LEAVE_SUPPORT). Both name
 * the one lead.
 */
export class LeaveSupportRequests1765641600000 implements MigrationInterface {
  name = 'LeaveSupportRequests1765641600000';

  async up(db: QueryRunner): Promise<void> {
    await db.query(`
      ALTER TABLE assignment_requests DROP CONSTRAINT assignment_requests_kind_check;
      ALTER TABLE assignment_requests ADD CONSTRAINT assignment_requests_kind_check
        CHECK (kind IN ('LEAD', 'CLIENT', 'LEAVE_SUPPORT', 'SUPPORT'));
      ALTER TABLE assignment_requests ADD COLUMN reason text;
      CREATE INDEX assignment_requests_support_idx ON assignment_requests (tenant_id, kind, status)
        WHERE kind IN ('LEAVE_SUPPORT', 'SUPPORT') AND status = 'PENDING';
    `);
  }

  /** Support requests are dropped: the table goes back to assignments only. */
  async down(db: QueryRunner): Promise<void> {
    await db.query(`
      DROP INDEX assignment_requests_support_idx;
      DELETE FROM assignment_requests WHERE kind IN ('LEAVE_SUPPORT', 'SUPPORT');
      ALTER TABLE assignment_requests DROP COLUMN reason;
      ALTER TABLE assignment_requests DROP CONSTRAINT assignment_requests_kind_check;
      ALTER TABLE assignment_requests ADD CONSTRAINT assignment_requests_kind_check
        CHECK (kind IN ('LEAD', 'CLIENT'));
    `);
  }
}
