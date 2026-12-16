import type { MigrationInterface, QueryRunner } from 'typeorm';

/** The agents of the accounts that are Admin and hold no other agent role. */
const ADMIN_AGENTS = `
  SELECT u.tenant_id, u.agent_code FROM users u
   WHERE 'ADMIN' = ANY (u.roles) AND NOT u.roles && ARRAY['GAD', 'BM', 'UM', 'FC']
     AND u.status <> 'ARCHIVED' AND u.tenant_id IS NOT NULL AND u.agent_code IS NOT NULL`;

/**
 * Decided 17/12/2026 (owner): the Admin has their own level on the agent tree, AD, between the GA
 * director (SUM) and BM, replacing the BM of 16/12/2026. The tree accepts the new rank, and the
 * Admins right under the director (or at the top) move to it; one placed elsewhere keeps their rank,
 * so nobody ends up above their own manager.
 */
export class AdminRankAd1768190400000 implements MigrationInterface {
  name = 'AdminRankAd1768190400000';

  async up(db: QueryRunner): Promise<void> {
    await db.query(`ALTER TABLE agents DROP CONSTRAINT agents_rank_check`);
    await db.query(`
      ALTER TABLE agents ADD CONSTRAINT agents_rank_check
        CHECK (rank IN ('SUM', 'AD', 'BM', 'UM', 'SA', 'FC'))`);
    await db.query(`
      UPDATE agents a SET rank = 'AD'
        FROM (${ADMIN_AGENTS}) admin
       WHERE a.tenant_id = admin.tenant_id AND a.agent_code = admin.agent_code
         AND a.rank IN ('BM', 'UM', 'SA', 'FC') AND a.removed_at IS NULL
         AND (a.manager_code IS NULL OR EXISTS (
               SELECT 1 FROM agents m
                WHERE m.tenant_id = a.tenant_id AND m.agent_code = a.manager_code AND m.rank = 'SUM'))`);
  }

  async down(db: QueryRunner): Promise<void> {
    await db.query(`UPDATE agents SET rank = 'BM' WHERE rank = 'AD'`);
    await db.query(`ALTER TABLE agents DROP CONSTRAINT agents_rank_check`);
    await db.query(`
      ALTER TABLE agents ADD CONSTRAINT agents_rank_check
        CHECK (rank IN ('SUM', 'BM', 'UM', 'SA', 'FC'))`);
  }
}
