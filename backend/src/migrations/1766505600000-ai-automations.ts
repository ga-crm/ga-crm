import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Slice 7f (decided 30/11/2026, Q-M5 and Q-M6): the assistant's scheduled and event work, each
 * switched on by the person themself (off by default). Only switches, no content, so the scheduler
 * reads them per GA; each person changes only their own through the API.
 */
export class AiAutomations1766505600000 implements MigrationInterface {
  name = 'AiAutomations1766505600000';

  async up(db: QueryRunner): Promise<void> {
    await db.query(`
      CREATE TABLE ai_automations (
        tenant_id  uuid NOT NULL REFERENCES tenants (id),
        user_id    uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
        -- Weekday mornings, once the GA's quiet hours end: the day ahead
        morning    boolean NOT NULL DEFAULT false,
        -- A lead just given to the person: a first message and when to call
        new_lead   boolean NOT NULL DEFAULT false,
        -- A client's birthday or policy anniversary today: a wish to send
        care       boolean NOT NULL DEFAULT false,
        -- Friday from 17:00: the week in review
        weekly     boolean NOT NULL DEFAULT false,
        updated_at timestamptz NOT NULL DEFAULT now(),
        PRIMARY KEY (tenant_id, user_id)
      );
      CREATE TRIGGER ai_automations_touch BEFORE UPDATE ON ai_automations
        FOR EACH ROW EXECUTE FUNCTION touch_updated_at();
      ALTER TABLE ai_automations ENABLE ROW LEVEL SECURITY;
      ALTER TABLE ai_automations FORCE ROW LEVEL SECURITY;
      CREATE POLICY tenant_isolation ON ai_automations
        USING (tenant_id = app_tenant()) WITH CHECK (tenant_id = app_tenant());
      GRANT SELECT, INSERT, UPDATE ON ai_automations TO crm_app;
    `);
  }

  async down(db: QueryRunner): Promise<void> {
    await db.query(`DROP TABLE ai_automations`);
  }
}
