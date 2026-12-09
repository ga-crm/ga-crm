import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Module `products`. Decided 10/12/2026 (owner), the scenario of 09/12/2026: the "Sản phẩm" sheet of
 * the three-sheet client file finds its products in the "Loại sản phẩm" sheet by "Mã sản phẩm",
 * and a code never blocks the file.
 *
 * - `product_code_requests` is each GA's queue of codes a file named that the shared catalogue
 *   lacks (NEW), or names under another name or type (DIFFERENT). A file never changes the
 *   catalogue; the GA director or Admin adds the code, merges it into another, or skips it.
 * - `products.alias_of`: a code merged into another stands for it (an older generation of the same
 *   product). Stored policies keep the code their file gave.
 */
export class ProductCodeReview1767456000000 implements MigrationInterface {
  name = 'ProductCodeReview1767456000000';

  async up(db: QueryRunner): Promise<void> {
    await db.query(`
      ALTER TABLE products ADD COLUMN alias_of text REFERENCES products (product_code);

      CREATE TABLE product_code_requests (
        id              uuid PRIMARY KEY DEFAULT uuidv7(),
        tenant_id       uuid NOT NULL REFERENCES tenants (id),
        product_code    text NOT NULL,
        -- NEW: the catalogue has no such code. DIFFERENT: it has, under another name or type.
        request_type    text NOT NULL CHECK (request_type IN ('NEW', 'DIFFERENT')),
        -- As the last file wrote them
        product_name    text,
        product_type    text,
        product_role    text,
        -- "Mã sản phẩm gốc": the code the file says this one stands for
        base_code       text,
        policy_count    integer NOT NULL DEFAULT 0,
        first_import_id uuid,
        first_file_name text,
        first_seen_at   timestamptz NOT NULL DEFAULT now(),
        last_seen_at    timestamptz NOT NULL DEFAULT now(),
        status          text NOT NULL DEFAULT 'PENDING'
          CHECK (status IN ('PENDING', 'ADDED', 'MERGED', 'SKIPPED')),
        -- MERGED: the code it now stands for
        merged_into     text,
        decided_by      uuid REFERENCES users (id),
        decided_at      timestamptz,
        UNIQUE (tenant_id, product_code, request_type)
      );
      CREATE INDEX product_code_requests_pending
        ON product_code_requests (tenant_id, last_seen_at DESC) WHERE status = 'PENDING';
      ALTER TABLE product_code_requests ENABLE ROW LEVEL SECURITY;
      ALTER TABLE product_code_requests FORCE ROW LEVEL SECURITY;
      CREATE POLICY tenant_isolation ON product_code_requests
        USING (tenant_id = app_tenant()) WITH CHECK (tenant_id = app_tenant());
      GRANT SELECT, INSERT, UPDATE ON product_code_requests TO crm_app;
    `);
  }

  async down(db: QueryRunner): Promise<void> {
    await db.query(`
      DROP TABLE product_code_requests;
      ALTER TABLE products DROP COLUMN alias_of;
    `);
  }
}
