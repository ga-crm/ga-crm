import type { MigrationInterface, QueryRunner } from 'typeorm';

/** The agents of the accounts that are Admin and hold no other agent role. */
const ADMIN_AGENTS = `
  SELECT u.tenant_id, u.agent_code FROM users u
   WHERE 'ADMIN' = ANY (u.roles) AND NOT u.roles && ARRAY['GAD', 'BM', 'UM', 'FC']
     AND u.status <> 'ARCHIVED' AND u.tenant_id IS NOT NULL AND u.agent_code IS NOT NULL`;

/**
 * Decided 16/12/2026 (owner): the GA's roles rank GAD, then Admin (AD), then BM, UM, FC and SA; at
 * the size of a GA the Admin is a BM on the agent tree, right under the GA director, instead of
 * the FC of 29/11/2026. Admins under someone other than the director keep their rank, so no
 * agent ends up under a manager of their own level.
 */
export class AdminRankBm1767974400000 implements MigrationInterface {
  name = 'AdminRankBm1767974400000';

  async up(db: QueryRunner): Promise<void> {
    await db.query(`
      UPDATE agents a SET rank = 'BM'
        FROM (${ADMIN_AGENTS}) admin
       WHERE a.tenant_id = admin.tenant_id AND a.agent_code = admin.agent_code
         AND a.rank IN ('FC', 'SA') AND a.removed_at IS NULL
         AND (a.manager_code IS NULL OR EXISTS (
               SELECT 1 FROM agents m
                WHERE m.tenant_id = a.tenant_id AND m.agent_code = a.manager_code AND m.rank = 'SUM'))`);
  }

  async down(db: QueryRunner): Promise<void> {
    // Only an Admin who manages nobody goes back to FC, so nobody sits under their own level
    await db.query(`
      UPDATE agents a SET rank = 'FC'
        FROM (${ADMIN_AGENTS}) admin
       WHERE a.tenant_id = admin.tenant_id AND a.agent_code = admin.agent_code
         AND a.rank = 'BM' AND a.removed_at IS NULL
         AND NOT EXISTS (SELECT 1 FROM agents r
                          WHERE r.tenant_id = a.tenant_id AND r.manager_code = a.agent_code)`);
  }
}
