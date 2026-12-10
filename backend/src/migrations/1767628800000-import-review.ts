import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Module `imports`. Decided 11/12/2026 (owner): a lead or client file a staff member sends waits
 * for the GA director or Admin, who writes it or sends it back with a note; and a written file can
 * be taken out again, so its uploader sends it once more. Other imports are not touched.
 *
 * - `submitted_at`: when the uploader sent the checked file for review (status PENDING_REVIEW).
 * - `reviewed_by`, `reviewed_at`, `review_note`: who approved or refused it, when, and the note
 *   the uploader follows (status REJECTED keeps the note).
 * - `reverted_by`, `reverted_at`, `revert_note`: who deleted what the written file put in, when,
 *   and why (status REVERTED).
 * - Statuses PENDING_REVIEW, REJECTED and REVERTED join the check.
 */
export class ImportReview1767628800000 implements MigrationInterface {
  async up(db: QueryRunner): Promise<void> {
    await db.query(`
      ALTER TABLE imports
        ADD COLUMN submitted_at timestamptz,
        ADD COLUMN reviewed_by uuid,
        ADD COLUMN reviewed_at timestamptz,
        ADD COLUMN review_note text,
        ADD COLUMN reverted_by uuid,
        ADD COLUMN reverted_at timestamptz,
        ADD COLUMN revert_note text;
      ALTER TABLE imports DROP CONSTRAINT imports_status_check;
      ALTER TABLE imports ADD CONSTRAINT imports_status_check
        CHECK (status IN ('PARSING', 'VALIDATED', 'COMMITTING', 'COMMITTED', 'FAILED',
                          'PENDING_REVIEW', 'REJECTED', 'REVERTED'));
      CREATE INDEX imports_status_idx ON imports (tenant_id, status, created_at DESC);
    `);
  }

  async down(db: QueryRunner): Promise<void> {
    await db.query(`
      DROP INDEX imports_status_idx;
      UPDATE imports SET status = 'FAILED' WHERE status IN ('PENDING_REVIEW', 'REJECTED');
      UPDATE imports SET status = 'COMMITTED' WHERE status = 'REVERTED';
      ALTER TABLE imports DROP CONSTRAINT imports_status_check;
      ALTER TABLE imports ADD CONSTRAINT imports_status_check
        CHECK (status IN ('PARSING', 'VALIDATED', 'COMMITTING', 'COMMITTED', 'FAILED'));
      ALTER TABLE imports
        DROP COLUMN revert_note, DROP COLUMN reverted_at, DROP COLUMN reverted_by,
        DROP COLUMN review_note, DROP COLUMN reviewed_at, DROP COLUMN reviewed_by,
        DROP COLUMN submitted_at;
    `);
  }
}
