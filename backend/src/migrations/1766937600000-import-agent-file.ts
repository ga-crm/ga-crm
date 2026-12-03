import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Module `imports`. Decided 03/12/2026: the insurer's contract list ("Danh sách hợp đồng còn hiệu lực
 * cá nhân") is the file of one agent, named on its "FC: mã - tên" line. An import of it keeps that
 * code, so IMP-16 checks its splits as an agent's own file whoever uploads it: a shared policy lists
 * only this agent's share, and the other agents of the policy stay.
 */
export class ImportAgentFile1766937600000 implements MigrationInterface {
  name = 'ImportAgentFile1766937600000';

  async up(db: QueryRunner): Promise<void> {
    await db.query(`ALTER TABLE imports ADD COLUMN agent_file text`);
  }

  async down(db: QueryRunner): Promise<void> {
    await db.query(`ALTER TABLE imports DROP COLUMN agent_file`);
  }
}
