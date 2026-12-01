import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Slice 7b-5 (docs/research/ai-va-goi-thue-bao.md, 3.4.c, layer 3): the database itself keeps the
 * AI assistant inside the asker's reach, even if a service forgets a filter.
 *
 * - `crm_ai`: no login, no BYPASSRLS. The API switches to it (`SET LOCAL ROLE`) in a read-only
 *   transaction for every record the assistant is about to read (`AiDb`).
 * - It may SELECT only the columns that decide reach: never a name, phone, e-mail, address or
 *   birth date, so even a query written to fetch them fails.
 * - RESTRICTIVE policies for `crm_ai` only, on top of the GA policy: leads of the asker's reach
 *   or that they support, clients they look after. The reach comes from the transaction
 *   (`app.ai_*`), set by the API from the session, like `app.tenant_id` (rule 2).
 */
export class AiReaderRole1766332800000 implements MigrationInterface {
  name = 'AiReaderRole1766332800000';

  async up(db: QueryRunner): Promise<void> {
    await db.query(`
      DO $$
      BEGIN
        -- Roles are cluster-wide: the test databases share it
        IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'crm_ai') THEN
          CREATE ROLE crm_ai NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;
        END IF;
      END $$;
      -- SET only, no INHERIT: crm_app may switch to crm_ai, but crm_ai's policies below must not
      -- apply to crm_app itself (a policy TO a role binds every role that inherits it)
      GRANT crm_ai TO crm_app WITH INHERIT FALSE, SET TRUE;

      -- The asker's reach, set per transaction; unset reads as "nothing"
      CREATE FUNCTION app_ai_lead_all() RETURNS boolean
        LANGUAGE sql STABLE PARALLEL SAFE
        AS $$ SELECT coalesce(current_setting('app.ai_lead_all', true), '') = '1' $$;
      CREATE FUNCTION app_ai_lead_codes() RETURNS text[]
        LANGUAGE sql STABLE PARALLEL SAFE
        AS $$ SELECT coalesce(nullif(current_setting('app.ai_lead_codes', true), ''), '{}')::text[] $$;
      CREATE FUNCTION app_ai_client_all() RETURNS boolean
        LANGUAGE sql STABLE PARALLEL SAFE
        AS $$ SELECT coalesce(current_setting('app.ai_client_all', true), '') = '1' $$;
      CREATE FUNCTION app_ai_client_codes() RETURNS text[]
        LANGUAGE sql STABLE PARALLEL SAFE
        AS $$ SELECT coalesce(nullif(current_setting('app.ai_client_codes', true), ''), '{}')::text[] $$;

      -- Only the columns that decide reach
      GRANT SELECT (id, tenant_id, assigned_agent_code, deleted_at, erased_at) ON leads TO crm_ai;
      GRANT SELECT (tenant_id, lead_id, user_id) ON lead_supporters TO crm_ai;
      GRANT SELECT (id, tenant_id, visible_agent_codes) ON clients TO crm_ai;

      -- LEAD-6 and decided 26/11/2026: the asker's leads, and those they support
      CREATE POLICY ai_reach ON leads AS RESTRICTIVE FOR SELECT TO crm_ai
        USING (
          deleted_at IS NULL AND erased_at IS NULL AND (
            app_ai_lead_all()
            OR assigned_agent_code = ANY (app_ai_lead_codes())
            OR EXISTS (
              SELECT 1 FROM lead_supporters s
               WHERE s.tenant_id = leads.tenant_id AND s.lead_id = leads.id
                 AND s.user_id = app_user()
            )
          )
        );
      CREATE POLICY ai_reach ON lead_supporters AS RESTRICTIVE FOR SELECT TO crm_ai
        USING (user_id = app_user());
      -- CUS-8: the clients the asker looks after (line managers do not see their line's, 27/11/2026)
      CREATE POLICY ai_reach ON clients AS RESTRICTIVE FOR SELECT TO crm_ai
        USING (app_ai_client_all() OR visible_agent_codes && app_ai_client_codes());
    `);
  }

  async down(db: QueryRunner): Promise<void> {
    await db.query(`
      DROP POLICY ai_reach ON clients;
      DROP POLICY ai_reach ON lead_supporters;
      DROP POLICY ai_reach ON leads;
      REVOKE SELECT ON clients, lead_supporters, leads FROM crm_ai;
      DROP FUNCTION app_ai_client_codes(), app_ai_client_all(), app_ai_lead_codes(), app_ai_lead_all();
      REVOKE crm_ai FROM crm_app;
    `);
  }
}
