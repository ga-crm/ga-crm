import type { MigrationInterface, QueryRunner } from 'typeorm';

/** Decided 24/12/2026 (owner): a GA links a second Google Sheet, of its clients and policies. */
export class GoogleSheetClients1769745600000 implements MigrationInterface {
  name = 'GoogleSheetClients1769745600000';

  async up(db: QueryRunner): Promise<void> {
    await db.query(`
      ALTER TABLE google_sheet_links ADD COLUMN kind text NOT NULL DEFAULT 'LEADS'
        CHECK (kind IN ('LEADS', 'CLIENTS'));
      ALTER TABLE google_sheet_links ALTER COLUMN kind DROP DEFAULT;
      DROP INDEX google_sheet_links_tenant_key;
      CREATE UNIQUE INDEX google_sheet_links_kind_key ON google_sheet_links (tenant_id, kind);
    `);
  }

  async down(db: QueryRunner): Promise<void> {
    await db.query(`
      DELETE FROM google_sheet_links WHERE kind <> 'LEADS';
      DROP INDEX google_sheet_links_kind_key;
      CREATE UNIQUE INDEX google_sheet_links_tenant_key ON google_sheet_links (tenant_id);
      ALTER TABLE google_sheet_links DROP COLUMN kind;
    `);
  }
}
