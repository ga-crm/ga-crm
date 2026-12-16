import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Decided 17/12/2026 (owner): the assignee updating a lead's care result, interest, stage or next
 * appointment is caring for it, so the daily round counts its days from then as well as from the
 * last contact. Back-fills the assignee's latest such change since they were given the lead.
 */
export class LeadCaredAt1768060800000 implements MigrationInterface {
  name = 'LeadCaredAt1768060800000';

  async up(db: QueryRunner): Promise<void> {
    await db.query(`ALTER TABLE leads ADD COLUMN cared_at timestamptz`);
    await db.query(`
      UPDATE leads l SET cared_at = cared.at
        FROM (
          SELECT h.tenant_id, h.lead_id, max(h.changed_at) AS at
            FROM lead_history h
            JOIN leads x ON x.tenant_id = h.tenant_id AND x.id = h.lead_id
            JOIN users u ON u.tenant_id = h.tenant_id AND u.id = h.changed_by
           WHERE h.field IN ('careStatus', 'interest', 'stage', 'nextAction')
             AND x.assigned_agent_code IS NOT NULL
             AND u.agent_code = x.assigned_agent_code
             AND h.changed_at >= coalesce(x.assigned_at, '-infinity')
           GROUP BY h.tenant_id, h.lead_id
        ) cared
       WHERE l.tenant_id = cared.tenant_id AND l.id = cared.lead_id`);
  }

  async down(db: QueryRunner): Promise<void> {
    await db.query(`ALTER TABLE leads DROP COLUMN cared_at`);
  }
}
