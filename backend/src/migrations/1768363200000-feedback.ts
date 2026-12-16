import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Decided 17/12/2026 (owner): anyone in a GA sends feedback on the platform, with up to three
 * screenshots, and the GA director reads it. The sender's name always shows. `images` lists the
 * screenshots the API re-encoded, stored under `t/<tenantId>/feedback/<id>/...`.
 */
export class Feedback1768363200000 implements MigrationInterface {
  name = 'Feedback1768363200000';

  async up(db: QueryRunner): Promise<void> {
    await db.query(`
      CREATE TABLE feedback (
        id          uuid PRIMARY KEY DEFAULT uuidv7(),
        tenant_id   uuid NOT NULL REFERENCES tenants (id),
        author_id   uuid NOT NULL REFERENCES users (id),
        kind        text NOT NULL CHECK (kind IN ('BUG', 'IDEA', 'HARD_TO_USE', 'OTHER')),
        body        text NOT NULL CHECK (char_length(body) BETWEEN 1 AND 2000),
        page        text CHECK (page IS NULL OR char_length(page) <= 200),
        images      jsonb NOT NULL DEFAULT '[]',
        created_at  timestamptz NOT NULL DEFAULT now()
      )`);
    await db.query(`CREATE INDEX feedback_list_idx ON feedback (tenant_id, created_at DESC)`);
    await db.query(`CREATE INDEX feedback_author_idx ON feedback (tenant_id, author_id, created_at)`);
    await db.query(`ALTER TABLE feedback ENABLE ROW LEVEL SECURITY`);
    await db.query(`ALTER TABLE feedback FORCE ROW LEVEL SECURITY`);
    await db.query(`
      CREATE POLICY tenant_isolation ON feedback
        USING (tenant_id = app_tenant()) WITH CHECK (tenant_id = app_tenant())`);
    await db.query(`GRANT SELECT, INSERT, UPDATE, DELETE ON feedback TO crm_app, crm_platform`);
  }

  async down(db: QueryRunner): Promise<void> {
    await db.query(`DROP TABLE feedback`);
  }
}
