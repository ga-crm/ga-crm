import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Module `agents`. Decided 09/12/2026 (owner): an agent removed from the tree leaves the tree, the
 * chart and every picker, but the row stays (AGT-1, DATA-8), so history keeps their name and old
 * reports keep their figures. Their customers went to the GA director when they were removed.
 */
export class AgentRemoval1767369600000 implements MigrationInterface {
  name = 'AgentRemoval1767369600000';

  async up(db: QueryRunner): Promise<void> {
    await db.query(`
      ALTER TABLE agents
        ADD COLUMN removed_at timestamptz,
        ADD COLUMN removed_by uuid;
    `);
  }

  async down(db: QueryRunner): Promise<void> {
    await db.query(`ALTER TABLE agents DROP COLUMN removed_at, DROP COLUMN removed_by;`);
  }
}
