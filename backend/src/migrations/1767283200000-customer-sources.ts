import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Module `leads`. Decided 09/12/2026 (owner): every GA has the sources "KH hội thảo" and "KH thị
 * trường". New GAs get them from DEFAULT_SOURCES; this adds them to the GAs already there, after
 * their own. A GA that has the same label (any case or marks) keeps its own value as it is.
 */
export class CustomerSources1767283200000 implements MigrationInterface {
  name = 'CustomerSources1767283200000';

  async up(db: QueryRunner): Promise<void> {
    await db.query(`
      INSERT INTO lead_options (tenant_id, kind, code, label, label_norm, sort_order)
      SELECT t.id, 'source', s.label, s.label, s.norm,
             s.position + COALESCE((SELECT max(o.sort_order) FROM lead_options o
                                     WHERE o.tenant_id = t.id AND o.kind = 'source'), 0)
        FROM tenants t
       CROSS JOIN (VALUES ('KH hội thảo', 'KH HOI THAO', 1),
                          ('KH thị trường', 'KH THI TRUONG', 2)) AS s (label, norm, position)
      ON CONFLICT DO NOTHING;
    `);
  }

  /** Keeps a source some lead uses: the lead would name a source the GA does not have. */
  async down(db: QueryRunner): Promise<void> {
    await db.query(`
      DELETE FROM lead_options o
       WHERE o.kind = 'source' AND o.code IN ('KH hội thảo', 'KH thị trường')
         AND NOT EXISTS (SELECT 1 FROM leads l WHERE l.tenant_id = o.tenant_id AND l.source = o.code);
    `);
  }
}
