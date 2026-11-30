import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Section 18.8 and AI-7, AI-35, AI-36: the assistant's conversations, messages and token usage.
 *
 * Conversations and messages are private to their user even inside the GA (AI-7, decided
 * 30/11/2026: the GA director cannot read them either). Besides the usual GA policy they carry a
 * RESTRICTIVE policy on `app_user()`, so a query that forgets the user still returns nothing of
 * anyone else's. `app_user()` is null when the transaction pinned no user, which matches no row.
 *
 * Usage holds counts only, no text, so the GA's usage screen (AI-37) reads it across users; it
 * outlives a deleted conversation (AI-36).
 */
export class AiConversations1766073600000 implements MigrationInterface {
  name = 'AiConversations1766073600000';

  async up(db: QueryRunner): Promise<void> {
    await db.query(`
      CREATE FUNCTION app_user() RETURNS uuid
        LANGUAGE sql STABLE PARALLEL SAFE
        AS $$ SELECT nullif(current_setting('app.user_id', true), '')::uuid $$;

      CREATE TABLE ai_conversations (
        id          uuid PRIMARY KEY DEFAULT uuidv7(),
        tenant_id   uuid NOT NULL REFERENCES tenants (id),
        user_id     uuid NOT NULL REFERENCES users (id),
        -- AI-1: the assistant (ASSISTANT, OPS, COACH or a custom one later)
        agent_kind  text NOT NULL,
        -- AI-4: the screen the conversation belongs to
        context     text NOT NULL,
        context_ref text,
        -- AI-35: the first question, at most 80 characters
        title       text NOT NULL,
        -- AI-19: token -> {type, ref, name}; names never leave the platform
        pseudonyms  jsonb NOT NULL DEFAULT '{}'::jsonb,
        created_at  timestamptz NOT NULL DEFAULT now(),
        updated_at  timestamptz NOT NULL DEFAULT now()
      );
      CREATE INDEX ai_conversations_user_idx
        ON ai_conversations (tenant_id, user_id, context, updated_at DESC);

      CREATE TABLE ai_messages (
        id              uuid PRIMARY KEY DEFAULT uuidv7(),
        tenant_id       uuid NOT NULL REFERENCES tenants (id),
        -- AI-36: deleting a conversation deletes its messages; usage keeps the counts
        conversation_id uuid NOT NULL REFERENCES ai_conversations (id) ON DELETE CASCADE,
        user_id         uuid NOT NULL REFERENCES users (id),
        role            text NOT NULL CHECK (role IN ('USER', 'ASSISTANT')),
        -- AI-20: the user's text as typed; the assistant's with tokens such as [L1]
        content         text NOT NULL,
        task            text,
        provider        text,
        model           text,
        created_at      timestamptz NOT NULL DEFAULT now()
      );
      CREATE INDEX ai_messages_conversation_idx ON ai_messages (conversation_id, created_at);

      -- AI-13, AI-37, AI-38: one row per model call; append only, no text
      CREATE TABLE ai_usage (
        id                 uuid PRIMARY KEY DEFAULT uuidv7(),
        tenant_id          uuid NOT NULL REFERENCES tenants (id),
        user_id            uuid NOT NULL REFERENCES users (id),
        conversation_id    uuid REFERENCES ai_conversations (id) ON DELETE SET NULL,
        message_id         uuid REFERENCES ai_messages (id) ON DELETE SET NULL,
        agent_kind         text NOT NULL,
        -- CHAT now; AUTOMATION, MEMORY and SUGGESTIONS in later slices
        feature            text NOT NULL,
        task               text,
        tier               text NOT NULL,
        provider           text NOT NULL,
        model              text NOT NULL,
        input_tokens       integer NOT NULL CHECK (input_tokens >= 0),
        cache_read_tokens  integer NOT NULL DEFAULT 0 CHECK (cache_read_tokens >= 0),
        cache_write_tokens integer NOT NULL DEFAULT 0 CHECK (cache_write_tokens >= 0),
        output_tokens      integer NOT NULL CHECK (output_tokens >= 0),
        reasoning_tokens   integer NOT NULL DEFAULT 0 CHECK (reasoning_tokens >= 0),
        -- The provider sent no counts (a stopped stream): estimated from the text
        estimated          boolean NOT NULL DEFAULT false,
        created_at         timestamptz NOT NULL DEFAULT now()
      );
      CREATE INDEX ai_usage_month_idx ON ai_usage (tenant_id, created_at);
      CREATE INDEX ai_usage_user_idx ON ai_usage (tenant_id, user_id, created_at);

      CREATE TRIGGER ai_conversations_touch BEFORE UPDATE ON ai_conversations
        FOR EACH ROW EXECUTE FUNCTION touch_updated_at();
    `);
    for (const table of ['ai_conversations', 'ai_messages', 'ai_usage'])
      await db.query(`
        ALTER TABLE ${table} ENABLE ROW LEVEL SECURITY;
        ALTER TABLE ${table} FORCE ROW LEVEL SECURITY;
        CREATE POLICY tenant_isolation ON ${table}
          USING (tenant_id = app_tenant()) WITH CHECK (tenant_id = app_tenant());
      `);
    for (const table of ['ai_conversations', 'ai_messages'])
      await db.query(`
        CREATE POLICY own_rows ON ${table} AS RESTRICTIVE
          USING (user_id = app_user()) WITH CHECK (user_id = app_user());
        -- No platform role: the platform never reads conversations (AI-7)
        GRANT SELECT, INSERT, UPDATE, DELETE ON ${table} TO crm_app;
      `);
    await db.query(`
      GRANT SELECT, INSERT ON ai_usage TO crm_app;
      GRANT SELECT ON ai_usage TO crm_platform;
    `);
  }

  async down(db: QueryRunner): Promise<void> {
    await db.query(`
      DROP TABLE ai_usage, ai_messages, ai_conversations;
      DROP FUNCTION app_user();
    `);
  }
}
