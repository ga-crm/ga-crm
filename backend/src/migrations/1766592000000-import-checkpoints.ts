import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * G7 stage 3 (docs/thiet-ke-he-thong.md section 13.1): a large import is written by a job on the
 * worker-heavy process. Its checkpoint keeps the plan the first attempt made and the batches
 * that failed, so a retried or restarted job resumes after the last committed batch and writes
 * exactly what was confirmed. How many batches are done stays in imports.progress, written in
 * the same transaction as each batch. Deleted with the staging rows when the import ends.
 */
export class ImportCheckpoints1766592000000 implements MigrationInterface {
  name = 'ImportCheckpoints1766592000000';

  async up(db: QueryRunner): Promise<void> {
    await db.query(`
      CREATE TABLE import_checkpoints (
        tenant_id    uuid NOT NULL,
        import_id    uuid NOT NULL,
        -- The plan of the first attempt, as written by imports/commit/plan-snapshot.util.ts
        plan         jsonb NOT NULL,
        -- Steps whose batch failed and was reported on its rows
        failed_steps integer[] NOT NULL DEFAULT '{}',
        -- Cycles the tree rebuild found (01_Agents), for the IMPORT audit
        cycles       integer NOT NULL DEFAULT 0,
        created_at   timestamptz NOT NULL DEFAULT now(),
        PRIMARY KEY (tenant_id, import_id),
        FOREIGN KEY (tenant_id, import_id) REFERENCES imports (tenant_id, id) ON DELETE CASCADE
      );
      ALTER TABLE import_checkpoints ENABLE ROW LEVEL SECURITY;
      ALTER TABLE import_checkpoints FORCE ROW LEVEL SECURITY;
      CREATE POLICY tenant_isolation ON import_checkpoints
        USING (tenant_id = app_tenant()) WITH CHECK (tenant_id = app_tenant());
      GRANT SELECT, INSERT, UPDATE, DELETE ON import_checkpoints TO crm_app;
    `);
  }

  async down(db: QueryRunner): Promise<void> {
    await db.query(`DROP TABLE import_checkpoints`);
  }
}
