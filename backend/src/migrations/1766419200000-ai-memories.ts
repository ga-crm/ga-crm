import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Slice 7e (decided 30/11/2026, Q-M1 to Q-M3): what the assistant learns about its user (tone,
 * habits, goals), never about clients or leads. The user's alone, like their conversations: the GA
 * director cannot read it (AI-7), and it goes when the account is archived (USER-10).
 */
export class AiMemories1766419200000 implements MigrationInterface {
  name = 'AiMemories1766419200000';

  async up(db: QueryRunner): Promise<void> {
    await db.query(`
      CREATE TABLE ai_memories (
        id                     uuid PRIMARY KEY DEFAULT uuidv7(),
        tenant_id              uuid NOT NULL REFERENCES tenants (id),
        user_id                uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
        kind                   text NOT NULL CHECK (kind IN ('PREFERENCE', 'STYLE', 'GOAL', 'HABIT')),
        content                text NOT NULL CHECK (length(content) BETWEEN 1 AND 300),
        -- Written by the assistant (AI) or edited by the user (USER)
        source                 text NOT NULL CHECK (source IN ('AI', 'USER')),
        source_conversation_id uuid REFERENCES ai_conversations (id) ON DELETE SET NULL,
        created_at             timestamptz NOT NULL DEFAULT now(),
        updated_at             timestamptz NOT NULL DEFAULT now()
      );
      CREATE INDEX ai_memories_user_idx ON ai_memories (tenant_id, user_id, updated_at DESC);
      CREATE TRIGGER ai_memories_touch BEFORE UPDATE ON ai_memories
        FOR EACH ROW EXECUTE FUNCTION touch_updated_at();
      ALTER TABLE ai_memories ENABLE ROW LEVEL SECURITY;
      ALTER TABLE ai_memories FORCE ROW LEVEL SECURITY;
      CREATE POLICY tenant_isolation ON ai_memories
        USING (tenant_id = app_tenant()) WITH CHECK (tenant_id = app_tenant());
      CREATE POLICY own_rows ON ai_memories AS RESTRICTIVE
        USING (user_id = app_user()) WITH CHECK (user_id = app_user());
      GRANT SELECT, INSERT, UPDATE, DELETE ON ai_memories TO crm_app;

      -- The newest message the assistant has learnt from in each conversation
      ALTER TABLE ai_conversations ADD COLUMN learnt_until timestamptz;
      -- updated_at means "last message" (the history is sorted by it, and the code sets it with
      -- each answer); bookkeeping such as learnt_until or the summary must not move it
      DROP TRIGGER ai_conversations_touch ON ai_conversations;
      -- Decided 30/11/2026: learning is on until the user turns it off
      ALTER TABLE ai_preferences ADD COLUMN memory boolean NOT NULL DEFAULT true;
    `);
  }

  async down(db: QueryRunner): Promise<void> {
    await db.query(`
      ALTER TABLE ai_preferences DROP COLUMN memory;
      CREATE TRIGGER ai_conversations_touch BEFORE UPDATE ON ai_conversations
        FOR EACH ROW EXECUTE FUNCTION touch_updated_at();
      ALTER TABLE ai_conversations DROP COLUMN learnt_until;
      DROP TABLE ai_memories;
    `);
  }
}
