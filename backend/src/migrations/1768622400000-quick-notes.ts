import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Decided 18/12/2026 (owner): "Sổ tay của tôi", quick notes a person jots from any screen. Only their
 * writer reads them; they belong to no lead or client and count in no report.
 */
export class QuickNotes1768622400000 implements MigrationInterface {
  name = 'QuickNotes1768622400000';

  async up(db: QueryRunner): Promise<void> {
    await db.query(`
      CREATE TABLE quick_notes (
        id          uuid PRIMARY KEY DEFAULT uuidv7(),
        tenant_id   uuid NOT NULL REFERENCES tenants (id),
        user_id     uuid NOT NULL REFERENCES users (id),
        body        text NOT NULL CHECK (char_length(body) BETWEEN 1 AND 2000),
        created_at  timestamptz NOT NULL DEFAULT now(),
        updated_at  timestamptz NOT NULL DEFAULT now()
      )`);
    await db.query(
      `CREATE INDEX quick_notes_owner_idx ON quick_notes (tenant_id, user_id, updated_at DESC)`,
    );
    await db.query(`ALTER TABLE quick_notes ENABLE ROW LEVEL SECURITY`);
    await db.query(`ALTER TABLE quick_notes FORCE ROW LEVEL SECURITY`);
    await db.query(`
      CREATE POLICY tenant_isolation ON quick_notes
        USING (tenant_id = app_tenant()) WITH CHECK (tenant_id = app_tenant())`);
    await db.query(
      `GRANT SELECT, INSERT, UPDATE, DELETE ON quick_notes TO crm_app, crm_platform`,
    );
  }

  async down(db: QueryRunner): Promise<void> {
    await db.query(`DROP TABLE quick_notes`);
  }
}
