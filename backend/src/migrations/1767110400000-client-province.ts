import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Module `clients`. Decided 07/12/2026 (owner): the client file's 24 columns include "Tỉnh/ Thành
 * Phố" of the policy owner, kept as the file writes it. It is not contact data (the address stays
 * private, PDP-3), and the assistant's role (`crm_ai`) is not granted it.
 */
export class ClientProvince1767110400000 implements MigrationInterface {
  name = 'ClientProvince1767110400000';

  async up(db: QueryRunner): Promise<void> {
    await db.query(`ALTER TABLE clients ADD COLUMN province text;`);
  }

  async down(db: QueryRunner): Promise<void> {
    await db.query(`ALTER TABLE clients DROP COLUMN province;`);
  }
}
