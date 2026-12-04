import type { MigrationInterface, QueryRunner } from 'typeorm';
import { normalizeName } from '../common/normalize.js';
import { buildTree } from '../modules/agents/tree/agent-tree.rules.js';

/**
 * Decided 29/11/2026 (docs/decisions.md): Admin sells too. An Admin with an agent code sits on the
 * agent tree as FC, right under the GA director, so they can own clients and leads and be given
 * them. Saving an account now does this; this adds the Admins that already had a code, then
 * recomputes the positions in their GAs.
 */
export class AdminOnTree1765468800000 implements MigrationInterface {
  name = 'AdminOnTree1765468800000';

  async up(db: QueryRunner): Promise<void> {
    const admins = (await db.query(`
      SELECT u.tenant_id AS "tenantId", u.agent_code AS "agentCode", u.name,
             (SELECT a.agent_code FROM agents a
                JOIN users d ON d.tenant_id = a.tenant_id AND d.agent_code = a.agent_code
               WHERE a.tenant_id = u.tenant_id AND 'GAD' = ANY (d.roles) AND d.status <> 'ARCHIVED'
               ORDER BY d.created_at LIMIT 1) AS "directorCode"
        FROM users u
       WHERE 'ADMIN' = ANY (u.roles) AND NOT u.roles && ARRAY['GAD', 'BM', 'UM', 'FC']
         AND u.status <> 'ARCHIVED' AND u.tenant_id IS NOT NULL AND u.agent_code IS NOT NULL
         AND NOT EXISTS (SELECT 1 FROM agents a
                          WHERE a.tenant_id = u.tenant_id AND a.agent_code = u.agent_code)
       ORDER BY u.created_at`)) as {
      tenantId: string;
      agentCode: string;
      name: string;
      directorCode: string | null;
    }[];
    for (const { tenantId, agentCode, name, directorCode } of admins)
      await db.query(
        `INSERT INTO agents (tenant_id, agent_code, name, name_norm, rank, status, manager_code)
         VALUES ($1, $2, $3, $4, 'FC', 'Đang hoạt động', $5)
         ON CONFLICT (tenant_id, agent_code) DO NOTHING`,
        [tenantId, agentCode, name, normalizeName(name), directorCode],
      );

    for (const tenantId of new Set(admins.map((row) => row.tenantId))) {
      const all = (await db.query(
        `SELECT agent_code AS "agentCode", manager_code AS "managerCode" FROM agents
          WHERE tenant_id = $1`,
        [tenantId],
      )) as { agentCode: string; managerCode: string | null }[];
      const { positions } = buildTree(
        all.map((agent) => ({
          agentCode: agent.agentCode,
          managerCode: agent.managerCode ?? undefined,
        })),
      );
      await db.query(
        `UPDATE agents a SET ancestors = m.ancestors, depth = m.depth
           FROM jsonb_to_recordset($2::jsonb) AS m(code text, ancestors text[], depth int)
          WHERE a.tenant_id = $1 AND a.agent_code = m.code`,
        [
          tenantId,
          JSON.stringify(
            [...positions].map(([code, position]) => ({ code, ...position })),
          ),
        ],
      );
    }
  }

  /** Nothing to undo: which Admins were added here is not kept, and the tree stays usable. */
  async down(): Promise<void> {}
}
