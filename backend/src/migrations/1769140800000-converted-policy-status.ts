import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Decided 21/12/2026 (owner): a lead won names its policy's status, one of two: "Đang hiệu lực" (the
 * contract is issued, and the lead moves to ISSUED) or "Chờ phát hành" (still being assessed). Before
 * that the agent typed the status, and words such as "Đã phát hành" or "Đang thẩm định" matched no
 * Success status, so the client showed a lapsed policy.
 *
 * - A policy entered by hand (origin MANUAL) whose status is one of those words takes the status it
 *   meant: issued words become "Đang hiệu lực", assessment words "Chờ phát hành". Statuses from
 *   Success are left alone.
 * - The lead won on a policy now in force moves from "Đã nộp HSYCBH" to "Đã phát hành HĐ", written in
 *   its history as the system's, as the conversion does today.
 *
 * `updated_at` is left alone, since the lead file import compares against it (IMP-26).
 */
export class ConvertedPolicyStatus1769140800000 implements MigrationInterface {
  name = 'ConvertedPolicyStatus1769140800000';

  async up(db: QueryRunner): Promise<void> {
    const word = `lower(regexp_replace(normalize(btrim(status), NFC), '\\s+', ' ', 'g'))`;
    await db.query(`
      UPDATE policies SET status = 'Đang hiệu lực'
       WHERE origin = 'MANUAL'
         AND ${word} IN ('đã phát hành', 'phát hành', 'đã phát hành hđ', 'đã phát hành hợp đồng',
                         'hiệu lực', 'đã hiệu lực', 'còn hiệu lực')`);
    await db.query(`
      UPDATE policies SET status = 'Chờ phát hành'
       WHERE origin = 'MANUAL'
         AND ${word} IN ('đang thẩm định', 'thẩm định', 'chờ thẩm định', 'chờ phát hành',
                         'đang chờ phát hành', 'chờ phát hành hợp đồng', 'đang chờ phát hành hợp đồng')`);

    await db.query(`
      CREATE TEMP TABLE issued_leads ON COMMIT DROP AS
      SELECT l.id, l.tenant_id, l.stage AS old_stage
        FROM leads l
        JOIN policies p ON p.tenant_id = l.tenant_id AND p.policy_no = l.policy_no
       WHERE l.deleted_at IS NULL AND l.link_status = 'CONFIRMED' AND l.client_id IS NOT NULL
         AND l.care_status = 'WON' AND l.stage = 'SUBMITTED'
         AND p.origin = 'MANUAL' AND p.status = 'Đang hiệu lực'
         AND p.holder_client_id = l.client_id`);
    await db.query(`
      INSERT INTO lead_history (tenant_id, lead_id, field, old_value, new_value, changed_by, changed_at)
      SELECT tenant_id, id, 'stage', old_stage, 'ISSUED', NULL::uuid, now() FROM issued_leads`);
    await db.query(`
      UPDATE leads l SET stage = 'ISSUED' FROM issued_leads m WHERE l.id = m.id`);
  }

  async down(): Promise<void> {
    // The statuses and stages stay: the words they replace matched nothing
  }
}
