import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Decided 20/12/2026 (owner): a lead once marked "Chốt xịt" keeps the mark, shown on its title as
 * "Từng chốt xịt", and a lead given out of the pool starts its care again ("Đang chăm sóc").
 *
 * `dropped_at` is the last time the lead was marked "Chốt xịt", filled from the history. A lead
 * given to someone after it was marked (the pool's leads handed out before this rule) starts again
 * now, written in its history as the system's change. Leads still held and marked "Chốt xịt" with
 * no later assignment go back to the pool in the next morning round.
 */
export class LeadDroppedAt1768881600000 implements MigrationInterface {
  name = 'LeadDroppedAt1768881600000';

  async up(db: QueryRunner): Promise<void> {
    await db.query(`ALTER TABLE leads ADD COLUMN dropped_at timestamptz`);
    await db.query(`
      UPDATE leads l SET dropped_at = h.at
        FROM (SELECT lead_id, max(changed_at) AS at FROM lead_history
               WHERE field = 'careStatus' AND new_value = 'DROPPED' GROUP BY lead_id) h
       WHERE l.id = h.lead_id`);
    // Given out after the mark: starts again, the history written first while it still says so
    const given = `care_status = 'DROPPED' AND assigned_agent_code IS NOT NULL AND erased_at IS NULL
      AND deleted_at IS NULL AND dropped_at IS NOT NULL AND assigned_at > dropped_at`;
    await db.query(`
      INSERT INTO lead_history (tenant_id, lead_id, field, old_value, new_value, changed_by, changed_at)
      SELECT tenant_id, id, 'careStatus', 'DROPPED', 'CARING', NULL::uuid, now() FROM leads WHERE ${given}
      UNION ALL
      SELECT tenant_id, id, 'stage', 'LOST', 'CONTACTED', NULL::uuid, now() FROM leads WHERE ${given} AND stage = 'LOST'`);
    await db.query(`
      UPDATE leads SET care_status = 'CARING',
             stage = CASE WHEN stage = 'LOST' THEN 'CONTACTED' ELSE stage END
       WHERE ${given}`);
  }

  async down(db: QueryRunner): Promise<void> {
    await db.query(`ALTER TABLE leads DROP COLUMN dropped_at`);
  }
}
