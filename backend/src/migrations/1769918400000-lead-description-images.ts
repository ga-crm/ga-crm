import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Decided 26/12/2026 (owner): the customer's description on the lead page carries images too. They
 * are uploaded like a note's image and wait the same way; saving the description puts them on it
 * (`in_description`). An image is on a note or on the description, never on both.
 */
export class LeadDescriptionImages1769918400000 implements MigrationInterface {
  name = 'LeadDescriptionImages1769918400000';

  async up(db: QueryRunner): Promise<void> {
    await db.query(`
      ALTER TABLE lead_note_images
        ADD COLUMN in_description boolean NOT NULL DEFAULT false,
        ADD CONSTRAINT lead_note_images_one_place CHECK (NOT (in_description AND interaction_id IS NOT NULL))`);
    await db.query(`DROP INDEX lead_note_images_waiting_idx`);
    await db.query(`
      CREATE INDEX lead_note_images_waiting_idx ON lead_note_images (tenant_id, created_at)
        WHERE interaction_id IS NULL AND NOT in_description`);
  }

  async down(db: QueryRunner): Promise<void> {
    await db.query(`DROP INDEX lead_note_images_waiting_idx`);
    await db.query(`
      CREATE INDEX lead_note_images_waiting_idx ON lead_note_images (tenant_id, created_at)
        WHERE interaction_id IS NULL`);
    await db.query(`ALTER TABLE lead_note_images DROP CONSTRAINT lead_note_images_one_place, DROP COLUMN in_description`);
  }
}
