import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Slice 7b-4: the user's 👍 / 👎 on an answer, and their own assistant preferences (decided
 * 30/11/2026: next-question suggestions are on by default and each person may turn them off).
 * Both are the user's alone, like their conversations (AI-7).
 */
export class AiFeedback1766246400000 implements MigrationInterface {
  name = 'AiFeedback1766246400000';

  async up(db: QueryRunner): Promise<void> {
    await db.query(`
      ALTER TABLE ai_messages
        ADD COLUMN feedback text CHECK (feedback IN ('UP', 'DOWN')),
        -- Why an answer was not good, chosen from a short list (no free text: it could hold PII)
        ADD COLUMN feedback_reason text,
        ADD COLUMN feedback_at timestamptz;

      CREATE TABLE ai_preferences (
        tenant_id   uuid NOT NULL REFERENCES tenants (id),
        user_id     uuid NOT NULL REFERENCES users (id),
        suggestions boolean NOT NULL DEFAULT true,
        updated_at  timestamptz NOT NULL DEFAULT now(),
        PRIMARY KEY (tenant_id, user_id)
      );
      ALTER TABLE ai_preferences ENABLE ROW LEVEL SECURITY;
      ALTER TABLE ai_preferences FORCE ROW LEVEL SECURITY;
      CREATE POLICY tenant_isolation ON ai_preferences
        USING (tenant_id = app_tenant()) WITH CHECK (tenant_id = app_tenant());
      CREATE POLICY own_rows ON ai_preferences AS RESTRICTIVE
        USING (user_id = app_user()) WITH CHECK (user_id = app_user());
      GRANT SELECT, INSERT, UPDATE ON ai_preferences TO crm_app;
      CREATE TRIGGER ai_preferences_touch BEFORE UPDATE ON ai_preferences
        FOR EACH ROW EXECUTE FUNCTION touch_updated_at();
    `);
  }

  async down(db: QueryRunner): Promise<void> {
    await db.query(`
      DROP TABLE ai_preferences;
      ALTER TABLE ai_messages
        DROP COLUMN feedback, DROP COLUMN feedback_reason, DROP COLUMN feedback_at;
    `);
  }
}
