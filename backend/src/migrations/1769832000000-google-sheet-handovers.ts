import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Decided 24/12/2026 (owner): what a Google Sheet gives to other agents waits for the GA director;
 * rows the CRM kept its own data for are listed; a new link only takes in the rows that changed.
 */
export class GoogleSheetHandovers1769832000000 implements MigrationInterface {
  name = 'GoogleSheetHandovers1769832000000';

  async up(db: QueryRunner): Promise<void> {
    await db.query(`
      ALTER TABLE imports ADD COLUMN handovers jsonb;
      ALTER TABLE google_sheet_links
        -- The fields row_hashes was made of, in order: each hash holds 8 characters a field
        ADD COLUMN hash_fields text[] NOT NULL DEFAULT '{}',
        -- [{ row, hash }]: edited rows the CRM kept its own data for
        ADD COLUMN kept_rows   jsonb  NOT NULL DEFAULT '[]',
        -- Handovers the director confirmed, until a run writes them
        ADD COLUMN handovers   jsonb  NOT NULL DEFAULT '[]';
      -- The old hashes were of whole rows: every row is read once more
      UPDATE google_sheet_links SET row_hashes = '{}';
    `);
  }

  async down(db: QueryRunner): Promise<void> {
    await db.query(`
      ALTER TABLE google_sheet_links
        DROP COLUMN hash_fields, DROP COLUMN kept_rows, DROP COLUMN handovers;
      UPDATE google_sheet_links SET row_hashes = '{}';
      ALTER TABLE imports DROP COLUMN handovers;
    `);
  }
}
