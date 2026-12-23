import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Decided 23/12/2026 (owner): a GA's Google Sheet of leads flows into the CRM on its own, one way.
 * One sheet per GA. `imports.source` tells its imports from the files people upload, so a file
 * someone starts never cancels them (IMP-2) and nobody writes one that still has problems.
 */
export class GoogleSheetLinks1769659200000 implements MigrationInterface {
  name = 'GoogleSheetLinks1769659200000';

  async up(db: QueryRunner): Promise<void> {
    await db.query(`
      ALTER TABLE imports ADD COLUMN source text NOT NULL DEFAULT 'FILE'
        CHECK (source IN ('FILE', 'GOOGLE_SHEET'));
      CREATE TABLE google_sheet_links (
        id                uuid PRIMARY KEY DEFAULT uuidv7(),
        tenant_id         uuid NOT NULL REFERENCES tenants (id),
        spreadsheet_id    text NOT NULL,
        title             text NOT NULL,
        tab_id            bigint NOT NULL,
        tab_name          text NOT NULL,
        header_row        integer NOT NULL CHECK (header_row BETWEEN 1 AND 100),
        -- [{ field, header, index }]: a column is found again by its header when it moves
        columns           jsonb NOT NULL,
        -- IMP-24: [{ value, agentCode }]
        agents            jsonb NOT NULL DEFAULT '[]',
        enabled           boolean NOT NULL DEFAULT false,
        -- Who set it up: rows are checked and written with this person's rights
        owner_id          uuid NOT NULL,
        status            text NOT NULL DEFAULT 'IDLE'
          CHECK (status IN ('IDLE', 'CHECKED', 'OK', 'BLOCKED', 'FAILED')),
        error_code        text,
        error_detail      text,
        -- When the problem on screen began: the warning pops up once per problem
        problem_since     timestamptz,
        open_import_id    uuid,
        written_import_id uuid,
        last_run_at       timestamptz,
        last_success_at   timestamptz,
        -- Hashes of the rows already taken in, so a run only checks what changed
        row_hashes        text[] NOT NULL DEFAULT '{}',
        running_until     timestamptz,
        created_at        timestamptz NOT NULL DEFAULT now(),
        updated_at        timestamptz NOT NULL DEFAULT now(),
        FOREIGN KEY (tenant_id, owner_id) REFERENCES users (tenant_id, id)
      );
      CREATE UNIQUE INDEX google_sheet_links_tenant_key ON google_sheet_links (tenant_id);
      ALTER TABLE google_sheet_links ENABLE ROW LEVEL SECURITY;
      ALTER TABLE google_sheet_links FORCE ROW LEVEL SECURITY;
      CREATE POLICY tenant_isolation ON google_sheet_links
        USING (tenant_id = app_tenant()) WITH CHECK (tenant_id = app_tenant());
      GRANT SELECT, INSERT, UPDATE, DELETE ON google_sheet_links TO crm_app, crm_platform;
    `);
  }

  async down(db: QueryRunner): Promise<void> {
    await db.query(`
      DROP TABLE google_sheet_links;
      ALTER TABLE imports DROP COLUMN source;
    `);
  }
}
