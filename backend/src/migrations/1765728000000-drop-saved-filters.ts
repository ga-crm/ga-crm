import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Decided 29/11/2026 (docs/decisions.md): the lead list no longer saves named filters (LEAD-38),
 * so their table goes. The filters a page uses still live in its URL.
 */
export class DropSavedFilters1765728000000 implements MigrationInterface {
  name = 'DropSavedFilters1765728000000';

  async up(db: QueryRunner): Promise<void> {
    await db.query(`DROP TABLE saved_filters`);
  }

  /** The table comes back empty: the filters it held are gone. */
  async down(db: QueryRunner): Promise<void> {
    await db.query(`
      CREATE TABLE saved_filters (
        id         uuid PRIMARY KEY DEFAULT uuidv7(),
        tenant_id  uuid NOT NULL REFERENCES tenants (id),
        user_id    uuid NOT NULL,
        screen     text NOT NULL DEFAULT 'leads',
        name       text NOT NULL,
        query      jsonb NOT NULL,
        created_at timestamptz NOT NULL,
        FOREIGN KEY (tenant_id, user_id) REFERENCES users (tenant_id, id)
      );
      CREATE UNIQUE INDEX saved_filters_name_key ON saved_filters (tenant_id, user_id, screen, name);
      ALTER TABLE saved_filters ENABLE ROW LEVEL SECURITY;
      ALTER TABLE saved_filters FORCE ROW LEVEL SECURITY;
      CREATE POLICY tenant_isolation ON saved_filters
        USING (tenant_id = app_tenant()) WITH CHECK (tenant_id = app_tenant());
      GRANT SELECT, INSERT, UPDATE, DELETE ON saved_filters TO crm_app, crm_platform;
    `);
  }
}
