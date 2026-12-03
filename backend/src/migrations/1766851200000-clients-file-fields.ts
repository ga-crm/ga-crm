import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Module `clients`. Decided 03/12/2026 (owner): the insurer's "DANH SÁCH HỢP ĐỒNG CÒN HIỆU LỰC CÁ
 * NHÂN" is the client file of the CRM, so a client keeps what it carries:
 * - email, home phone and address: contact data, shown only to the agent who looks after the client
 *   (PDP-3 as changed that day); a file only fills them while they are empty (CUS-3);
 * - "thông tin chăm sóc": a free note on how to care for the client, never sent to the assistant;
 * - the two D-Connect columns, back after the decision of 29/11/2026 dropped them.
 * The assistant's database role (`crm_ai`) is granted columns one by one, so it reads none of these.
 */
export class ClientsFileFields1766851200000 implements MigrationInterface {
  name = 'ClientsFileFields1766851200000';

  async up(db: QueryRunner): Promise<void> {
    await db.query(`
      ALTER TABLE clients
        ADD COLUMN email                  text,
        ADD COLUMN home_phone             text,
        ADD COLUMN address                text,
        ADD COLUMN care_info              text,
        ADD COLUMN uses_dconnect          boolean,
        ADD COLUMN dconnect_last_login_at timestamptz;
    `);
  }

  async down(db: QueryRunner): Promise<void> {
    await db.query(`
      ALTER TABLE clients
        DROP COLUMN email,
        DROP COLUMN home_phone,
        DROP COLUMN address,
        DROP COLUMN care_info,
        DROP COLUMN uses_dconnect,
        DROP COLUMN dconnect_last_login_at;
    `);
  }
}
