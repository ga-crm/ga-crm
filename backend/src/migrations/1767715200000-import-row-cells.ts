import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Module `imports`. Decided 11/12/2026 (owner): the GA director or Admin corrects the cells of a
 * file waiting for review, or leaves rows out, instead of sending it back. A staged row keeps the
 * cells it was read from, and a row refused at the cell stage is staged too (with no `data`), so
 * the reviewer can correct it.
 *
 * - `cells`: the cells of the row, in the order of the sheet's `fields`.
 * - `data`, `key`: null for a row refused at the cell stage; planning and writing skip it.
 */
export class ImportRowCells1767715200000 implements MigrationInterface {
  async up(db: QueryRunner): Promise<void> {
    await db.query(`
      ALTER TABLE import_rows
        ADD COLUMN cells jsonb,
        ALTER COLUMN data DROP NOT NULL,
        ALTER COLUMN key DROP NOT NULL
    `);
  }

  async down(db: QueryRunner): Promise<void> {
    await db.query(`
      DELETE FROM import_rows WHERE data IS NULL OR key IS NULL;
      ALTER TABLE import_rows
        DROP COLUMN cells,
        ALTER COLUMN data SET NOT NULL,
        ALTER COLUMN key SET NOT NULL
    `);
  }
}
