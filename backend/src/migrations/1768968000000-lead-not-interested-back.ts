import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Decided 20/12/2026 (owner): only "Chốt xịt" sends a lead back to the pool; "Không quan tâm"
 * (as an interest or a care result) no longer does. One GA had renamed the care result to
 * "Đang chăm sóc-Tiềm năng cao", so its agents lost the leads they marked so.
 *
 * Leads still in the pool for that reason go back to the agent who held them, when the agent still
 * works for the GA, with the stage they had before "Thất bại". Written in the history as the
 * system's change, so "Lịch sử phân công" shows it.
 */
export class LeadNotInterestedBack1768968000000 implements MigrationInterface {
  name = 'LeadNotInterestedBack1768968000000';

  async up(db: QueryRunner): Promise<void> {
    await db.query(`
      CREATE TEMP TABLE back ON COMMIT DROP AS
      SELECT l.id, l.tenant_id, l.released_from AS code, l.stage AS stage_now,
             coalesce((SELECT h.old_value FROM lead_history h
                        WHERE h.lead_id = l.id AND h.field = 'stage' AND h.new_value = 'LOST'
                          AND h.changed_at <= l.released_at
                        ORDER BY h.changed_at DESC LIMIT 1),
                      CASE WHEN l.stage = 'LOST' THEN 'CONTACTED' ELSE l.stage END) AS stage_then
        FROM leads l
       WHERE l.release_reason = 'NOT_INTERESTED' AND l.assigned_agent_code IS NULL
         AND l.released_from IS NOT NULL AND l.deleted_at IS NULL AND l.erased_at IS NULL
         AND EXISTS (SELECT 1 FROM users u WHERE u.tenant_id = l.tenant_id
                       AND u.agent_code = l.released_from AND u.status = 'ACTIVE')
         AND NOT EXISTS (SELECT 1 FROM agents g WHERE g.tenant_id = l.tenant_id
                           AND g.agent_code = l.released_from AND g.status = 'Ngưng hoạt động')`);
    await db.query(`
      INSERT INTO lead_history (tenant_id, lead_id, field, old_value, new_value, changed_by, changed_at)
      SELECT tenant_id, id, 'assignee', NULL, code, NULL::uuid, now() FROM back
      UNION ALL
      SELECT tenant_id, id, 'stage', stage_now, stage_then, NULL::uuid, now() FROM back
       WHERE stage_then IS DISTINCT FROM stage_now`);
    await db.query(`
      UPDATE leads l SET assigned_agent_code = b.code, assigned_at = now(), stage = b.stage_then,
             released_at = NULL, released_from = NULL, release_reason = NULL
        FROM back b WHERE l.id = b.id`);
  }

  async down(): Promise<void> {
    // The leads stay with their agents
  }
}
