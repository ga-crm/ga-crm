import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Decided 22/12/2026 (owner): people sign in to the marketing hub, a project of its own, with their
 * CRM account. One row is one sign-in under way; it lives a minute and is spent by reading it.
 */
export class HubSignIn1769572800000 implements MigrationInterface {
  name = 'HubSignIn1769572800000';

  async up(db: QueryRunner): Promise<void> {
    await db.query(`
      CREATE TABLE hub_sign_in_codes (
        id             uuid PRIMARY KEY DEFAULT uuidv7(),
        tenant_id      uuid NOT NULL REFERENCES tenants (id),
        user_id        uuid NOT NULL,
        code_hash      text NOT NULL,
        -- PKCE (RFC 7636, S256): only who started the sign-in can finish it
        code_challenge text NOT NULL,
        expires_at     timestamptz NOT NULL,
        FOREIGN KEY (tenant_id, user_id) REFERENCES users (tenant_id, id) ON DELETE CASCADE
      );
      CREATE UNIQUE INDEX hub_sign_in_codes_hash_key ON hub_sign_in_codes (code_hash);
      CREATE INDEX hub_sign_in_codes_user_idx ON hub_sign_in_codes (tenant_id, user_id);
      ALTER TABLE hub_sign_in_codes ENABLE ROW LEVEL SECURITY;
      ALTER TABLE hub_sign_in_codes FORCE ROW LEVEL SECURITY;
      CREATE POLICY tenant_isolation ON hub_sign_in_codes
        USING (tenant_id = app_tenant()) WITH CHECK (tenant_id = app_tenant());
      GRANT SELECT, INSERT, UPDATE, DELETE ON hub_sign_in_codes TO crm_app, crm_platform;
    `);
  }

  async down(db: QueryRunner): Promise<void> {
    await db.query('DROP TABLE hub_sign_in_codes');
  }
}
