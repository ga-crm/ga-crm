import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Decided 22/12/2026 (owner): each care result of the catalogue may say how often the agent must log
 * care for a lead that has it ("cập nhật tối thiểu N ngày 1 lần"), in days; NULL means no reminder.
 * The hidden "Đang chăm sóc" (CARING) carries the one for the leads with no care result yet too.
 * Every GA starts with the owner's example: "Tiềm năng cao" every 2 days, "Tiềm năng thấp" every
 * month (30 days), "Đang chăm sóc" and no result yet every 3 days.
 */
export class LeadCareEvery1769227200000 implements MigrationInterface {
  name = 'LeadCareEvery1769227200000';

  async up(db: QueryRunner): Promise<void> {
    await db.query(`
      ALTER TABLE lead_options
        ADD COLUMN care_every_days integer
          CHECK (care_every_days BETWEEN 1 AND 365)`);
    await db.query(`
      UPDATE lead_options
         SET care_every_days = CASE code
               WHEN 'HIGH_POTENTIAL' THEN 2
               WHEN 'LOW_POTENTIAL' THEN 30
               WHEN 'CARING' THEN 3
             END
       WHERE kind = 'care_status'
         AND code IN ('HIGH_POTENTIAL', 'LOW_POTENTIAL', 'CARING')`);
  }

  async down(db: QueryRunner): Promise<void> {
    await db.query(`ALTER TABLE lead_options DROP COLUMN care_every_days`);
  }
}
