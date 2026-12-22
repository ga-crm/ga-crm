import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Decided 22/12/2026 (owner): a lead file never adds values to a GA's lists, and what it cannot
 * match is "Chưa xác định". The value the system gave leads with no source, "Chưa rõ nguồn", takes
 * that name on the list, the leads and what was moved into it, and becomes a system value.
 *
 * A GA that already has its own "Chưa xác định" source, or that renamed or moved "Chưa rõ nguồn",
 * keeps its values as they are. `updated_at` of leads is left alone (IMP-26).
 */
export class UndeterminedSource1769313600000 implements MigrationInterface {
  name = 'UndeterminedSource1769313600000';

  async up(db: QueryRunner): Promise<void> {
    await db.query(`
      CREATE TEMP TABLE unclear_sources ON COMMIT DROP AS
      SELECT o.id, o.tenant_id FROM lead_options o
       WHERE o.kind = 'source' AND o.code = 'Chưa rõ nguồn' AND o.label = 'Chưa rõ nguồn'
         AND o.merged_into IS NULL
         AND NOT EXISTS (SELECT 1 FROM lead_options other
                          WHERE other.tenant_id = o.tenant_id AND other.kind = 'source'
                            AND (other.code = 'Chưa xác định' OR other.label_norm = 'CHUA XAC DINH'))`);
    await db.query(`
      UPDATE lead_options o
         SET code = 'Chưa xác định', label = 'Chưa xác định', label_norm = 'CHUA XAC DINH',
             built_in = true, is_default = true, active = true
        FROM unclear_sources u WHERE o.id = u.id`);
    await db.query(`
      UPDATE lead_options o SET merged_into = 'Chưa xác định'
        FROM unclear_sources u
       WHERE o.tenant_id = u.tenant_id AND o.kind = 'source' AND o.merged_into = 'Chưa rõ nguồn'`);
    await db.query(`
      UPDATE leads l SET source = 'Chưa xác định'
        FROM unclear_sources u
       WHERE l.tenant_id = u.tenant_id AND l.source = 'Chưa rõ nguồn'`);
  }

  async down(): Promise<void> {
    // The name stays: both say that nobody knows the source
  }
}
