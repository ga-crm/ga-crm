import type { MigrationInterface, QueryRunner } from 'typeorm';
import { normalizeName } from '../common/normalize.js';
import { buildTree } from '../modules/agents/tree/agent-tree.rules.js';

/**
 * Decided 29/11/2026 (docs/decisions.md): a GA director with an agent code heads the GA's agent tree.
 * Creating a GA now puts the director there; this adds the directors of GAs created before, whose
 * code is not on the tree yet, as SUM roots, then recomputes the positions of agents that already
 * named them as manager.
 */
export class DirectorOnTree1765382400000 implements MigrationInterface {
  name = 'DirectorOnTree1765382400000';

  async up(db: QueryRunner): Promise<void> {
    const directors = (await db.query(`
      SELECT u.tenant_id AS "tenantId", u.agent_code AS "agentCode", u.name
        FROM users u
       WHERE 'GAD' = ANY (u.roles) AND u.status <> 'ARCHIVED'
         AND u.tenant_id IS NOT NULL AND u.agent_code IS NOT NULL
         AND NOT EXISTS (SELECT 1 FROM agents a
                          WHERE a.tenant_id = u.tenant_id AND a.agent_code = u.agent_code)
       ORDER BY u.created_at`)) as {
      tenantId: string;
      agentCode: string;
      name: string;
    }[];
    for (const { tenantId, agentCode, name } of directors)
      await db.query(
        `INSERT INTO agents (tenant_id, agent_code, name, name_norm, rank, status)
         VALUES ($1, $2, $3, $4, 'SUM', 'Đang hoạt động')
         ON CONFLICT (tenant_id, agent_code) DO NOTHING`,
        [tenantId, agentCode, name, normalizeName(name)],
      );

    for (const tenantId of new Set(directors.map((row) => row.tenantId))) {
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

  /** Nothing to undo: which directors were added here is not kept, and the tree stays usable. */
  async down(): Promise<void> {}
}
