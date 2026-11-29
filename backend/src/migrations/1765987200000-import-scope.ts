import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Decided 30/11/2026 (docs/decisions.md): each "Dữ liệu" screen imports one kind of Success data,
 * and the server keeps to it. The import records which: clients and their policies (02-05), the
 * agent tree (01) or the agents' activities (07). Lead files and imports made before have none.
 */
export class ImportScope1765987200000 implements MigrationInterface {
  name = 'ImportScope1765987200000';

  async up(db: QueryRunner): Promise<void> {
    await db.query(`
      ALTER TABLE imports ADD COLUMN scope text
        CHECK (scope IS NULL OR scope IN ('CLIENTS', 'AGENTS', 'ACTIVITIES'));
    `);
  }

  async down(db: QueryRunner): Promise<void> {
    await db.query(`ALTER TABLE imports DROP COLUMN scope`);
  }
}
