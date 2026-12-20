import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Decided 20/12/2026 (owner): the care result "Đang chăm sóc" (CARING) gives way to two system codes,
 * "Tiềm năng thấp" (LOW_POTENTIAL) and "Tiềm năng cao" (HIGH_POTENTIAL), counted each on its own.
 * The care results now read, in this order: Không quan tâm, Tiềm năng thấp, Tiềm năng cao, Đã chốt,
 * Chốt xịt. The labels are short so the choices take little room (owner, 20/12/2026).
 *
 * - Every lead "Đang chăm sóc" becomes "Tiềm năng thấp"; CARING stays, hidden, so old history reads.
 * - A value a GA added itself for either level ("Đang chăm sóc-Tiềm năng thấp") moves into the system
 *   code, as a merge does: its leads take the code and the value stays hidden, its name marked "(cũ)".
 * - A GA that renamed the system "Không quan tâm" to "...Tiềm năng cao" (to stand in for the missing
 *   level) gets its name back, and the leads it marked so become "Tiềm năng cao".
 * - A lead still being cared for is not lost: one of these that stood at "Thất bại" goes back to the
 *   stage it had before, or "Đã liên hệ".
 *
 * Every change is written in the lead's history as the system's. `updated_at` is left alone, since
 * the lead file import compares against it (IMP-26).
 */
export class CarePotentialLevels1769054400000 implements MigrationInterface {
  name = 'CarePotentialLevels1769054400000';

  async up(db: QueryRunner): Promise<void> {
    // The level each care value of a GA moves into, by the words of its name
    await db.query(`
      CREATE TEMP TABLE care_moves ON COMMIT DROP AS
      SELECT o.tenant_id, o.id AS option_id, o.code AS old_code, o.built_in,
             CASE
               WHEN o.code = 'CARING' THEN 'LOW_POTENTIAL'
               WHEN regexp_replace(o.label_norm, '[^A-Z]', '', 'g') LIKE '%TIEMNANGTHAP%' THEN 'LOW_POTENTIAL'
               ELSE 'HIGH_POTENTIAL'
             END AS new_code
        FROM lead_options o
       WHERE o.kind = 'care_status' AND o.merged_into IS NULL
         AND (o.code = 'CARING'
              OR (o.code = 'NOT_INTERESTED'
                  AND regexp_replace(o.label_norm, '[^A-Z]', '', 'g') LIKE '%TIEMNANGCAO%')
              OR (NOT o.built_in AND o.code NOT IN ('LOW_POTENTIAL', 'HIGH_POTENTIAL')
                  AND regexp_replace(o.label_norm, '[^A-Z]', '', 'g') ~ 'TIEMNANG(CAO|THAP)'))`);

    // A GA's own value frees its name for the system one, then hides, moved into it
    await db.query(`
      UPDATE lead_options o
         SET label = o.label || ' (cũ)', label_norm = o.label_norm || ' (CU)',
             active = false, merged_into = m.new_code
        FROM care_moves m
       WHERE o.id = m.option_id AND NOT m.built_in`);
    // The renamed "Không quan tâm" takes its name back
    await db.query(`
      UPDATE lead_options o SET label = 'Không quan tâm', label_norm = 'KHONG QUAN TAM'
        FROM care_moves m
       WHERE o.id = m.option_id AND m.old_code = 'NOT_INTERESTED'
         AND NOT EXISTS (SELECT 1 FROM lead_options x
                          WHERE x.tenant_id = o.tenant_id AND x.kind = 'care_status'
                            AND x.label_norm = 'KHONG QUAN TAM' AND x.id <> o.id)`);

    // The two levels, in every GA that has a catalogue (a GA without one gets them on first read)
    await db.query(`
      INSERT INTO lead_options (tenant_id, kind, code, label, label_norm, sort_order, built_in)
      SELECT t.tenant_id, 'care_status', v.code, v.label, v.norm, v.sort, true
        FROM (SELECT DISTINCT tenant_id FROM lead_options WHERE kind = 'care_status') t
       CROSS JOIN (VALUES
         ('LOW_POTENTIAL', 'Tiềm năng thấp', 'TIEM NANG THAP', 2),
         ('HIGH_POTENTIAL', 'Tiềm năng cao', 'TIEM NANG CAO', 3)
       ) AS v(code, label, norm, sort)
      ON CONFLICT DO NOTHING`);

    // The leads that change; one being cared for leaves "Thất bại" for the stage it had before
    await db.query(`
      CREATE TEMP TABLE lead_moves ON COMMIT DROP AS
      SELECT l.id, l.tenant_id, l.care_status AS old_care, m.new_code AS new_care,
             l.stage AS old_stage,
             CASE
               WHEN l.stage = 'LOST' THEN
                 coalesce((SELECT h.old_value FROM lead_history h
                            WHERE h.tenant_id = l.tenant_id AND h.lead_id = l.id
                              AND h.field = 'stage' AND h.new_value = 'LOST'
                              AND h.old_value IS NOT NULL AND h.old_value <> 'LOST'
                            ORDER BY h.changed_at DESC LIMIT 1),
                          'CONTACTED')
               ELSE l.stage
             END AS new_stage
        FROM leads l
        JOIN care_moves m ON m.tenant_id = l.tenant_id AND m.old_code = l.care_status`);
    await db.query(`
      INSERT INTO lead_history (tenant_id, lead_id, field, old_value, new_value, changed_by, changed_at)
      SELECT tenant_id, id, 'careStatus', old_care, new_care, NULL::uuid, now() FROM lead_moves
      UNION ALL
      SELECT tenant_id, id, 'stage', old_stage, new_stage, NULL::uuid, now() FROM lead_moves
       WHERE new_stage IS DISTINCT FROM old_stage`);
    await db.query(`
      UPDATE leads l SET care_status = m.new_care, stage = m.new_stage
        FROM lead_moves m WHERE l.id = m.id`);

    // "Đang chăm sóc" stays for old history only; the care results in the owner's order
    await db.query(`
      UPDATE lead_options SET active = false
       WHERE kind = 'care_status' AND code = 'CARING'`);
    await db.query(`
      UPDATE lead_options o SET sort_order = r.n
        FROM (SELECT id, row_number() OVER (
                       PARTITION BY tenant_id
                       ORDER BY CASE code
                                  WHEN 'NOT_INTERESTED' THEN 1 WHEN 'LOW_POTENTIAL' THEN 2
                                  WHEN 'HIGH_POTENTIAL' THEN 3 WHEN 'WON' THEN 4
                                  WHEN 'DROPPED' THEN 5 ELSE 6 END,
                                NOT active, sort_order, code) AS n
                FROM lead_options WHERE kind = 'care_status') r
       WHERE o.id = r.id`);
  }

  async down(): Promise<void> {
    // The leads keep their level; "Đang chăm sóc" can be shown again in the catalogue
  }
}
