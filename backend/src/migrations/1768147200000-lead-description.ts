import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Decided 17/12/2026 (owner): a short description of the customer on the lead page, written and
 * changed in place by whoever works the lead. Personal like a note, so a PDP erase clears it.
 */
export class LeadDescription1768147200000 implements MigrationInterface {
  name = 'LeadDescription1768147200000';

  async up(db: QueryRunner): Promise<void> {
    await db.query(`ALTER TABLE leads ADD COLUMN description text`);
  }

  async down(db: QueryRunner): Promise<void> {
    await db.query(`ALTER TABLE leads DROP COLUMN description`);
  }
}
