import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Decided 29/11/2026 (docs/decisions.md): the app stands alone and holds nothing about the client's
 * use of D-Connect, DLVN's own app (CUS-2, MAN-2, the NO_DCONNECT signal). The Success import no
 * longer reads those columns.
 */
export class DropDconnect1765814400000 implements MigrationInterface {
  name = 'DropDconnect1765814400000';

  async up(db: QueryRunner): Promise<void> {
    await db.query(`
      ALTER TABLE clients DROP COLUMN uses_dconnect, DROP COLUMN dconnect_last_login_at;
    `);
  }

  /** The columns come back empty. */
  async down(db: QueryRunner): Promise<void> {
    await db.query(`
      ALTER TABLE clients ADD COLUMN uses_dconnect boolean, ADD COLUMN dconnect_last_login_at timestamptz;
    `);
  }
}
