import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Decided 29/11/2026 (docs/decisions.md): a value of a GA's lead lists may carry an icon from a
 * fixed set, shown beside its name. The key is checked by the API; here only its form.
 */
export class LeadOptionIcons1765900800000 implements MigrationInterface {
  name = 'LeadOptionIcons1765900800000';

  async up(db: QueryRunner): Promise<void> {
    await db.query(`
      ALTER TABLE lead_options ADD COLUMN icon text CHECK (icon IS NULL OR icon ~ '^[a-z0-9-]{1,40}$');
    `);
  }

  async down(db: QueryRunner): Promise<void> {
    await db.query(`ALTER TABLE lead_options DROP COLUMN icon`);
  }
}
