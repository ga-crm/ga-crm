import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Decided 17/12/2026 (owner): images on a lead's notes. An image is uploaded first and waits
 * (`interaction_id` NULL) until a note or a contact carries it; one left waiting a day is removed.
 * The bytes live in object storage under `t/<tenantId>/lead-notes/...`, the full image and a small
 * one, both re-encoded by the API without metadata. `sha256` is of the uploaded bytes, so the same
 * photo picked twice waits once.
 */
export class LeadNoteImages1768276800000 implements MigrationInterface {
  name = 'LeadNoteImages1768276800000';

  async up(db: QueryRunner): Promise<void> {
    await db.query(`
      CREATE TABLE lead_note_images (
        id              uuid PRIMARY KEY DEFAULT uuidv7(),
        tenant_id       uuid NOT NULL REFERENCES tenants (id),
        lead_id         uuid NOT NULL REFERENCES leads (id) ON DELETE CASCADE,
        interaction_id  uuid REFERENCES interactions (id) ON DELETE CASCADE,
        uploader_id     uuid NOT NULL REFERENCES users (id),
        storage_key     text NOT NULL,
        thumb_key       text NOT NULL,
        size            integer NOT NULL CHECK (size > 0),
        width           integer NOT NULL CHECK (width > 0),
        height          integer NOT NULL CHECK (height > 0),
        sha256          text NOT NULL,
        created_at      timestamptz NOT NULL DEFAULT now()
      )`);
    await db.query(`CREATE INDEX lead_note_images_note_idx ON lead_note_images (tenant_id, interaction_id)`);
    await db.query(`CREATE INDEX lead_note_images_lead_idx ON lead_note_images (tenant_id, lead_id)`);
    await db.query(`CREATE INDEX lead_note_images_uploader_idx ON lead_note_images (tenant_id, uploader_id, created_at)`);
    await db.query(`
      CREATE INDEX lead_note_images_waiting_idx ON lead_note_images (tenant_id, created_at)
        WHERE interaction_id IS NULL`);
    await db.query(`ALTER TABLE lead_note_images ENABLE ROW LEVEL SECURITY`);
    await db.query(`ALTER TABLE lead_note_images FORCE ROW LEVEL SECURITY`);
    await db.query(`
      CREATE POLICY tenant_isolation ON lead_note_images
        USING (tenant_id = app_tenant()) WITH CHECK (tenant_id = app_tenant())`);
    await db.query(`GRANT SELECT, INSERT, UPDATE, DELETE ON lead_note_images TO crm_app, crm_platform`);
  }

  async down(db: QueryRunner): Promise<void> {
    await db.query(`DROP TABLE lead_note_images`);
  }
}
