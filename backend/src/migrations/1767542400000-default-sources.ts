import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Module `leads`. Decided 10/12/2026 (owner): a GA's lead sources are either default ones, which the
 * GA director or Admin keeps, or ones an agent's file added (IMP-25). A file source can be made a
 * default, or moved into another source: its leads take that source, and a later file naming it is
 * read as that source.
 *
 * - `lead_options.is_default`: a default source. Existing GAs start with the two every GA has
 *   (DEFAULT_SOURCES) and the sources added through the catalogue's "add many"; the rest were
 *   added by files and wait for the director's review.
 * - `lead_options.merged_into`: the code of the source this one was moved into; such a value is
 *   hidden and no lead carries it.
 */
export class DefaultSources1767542400000 implements MigrationInterface {
  name = 'DefaultSources1767542400000';

  async up(db: QueryRunner): Promise<void> {
    await db.query(`
      ALTER TABLE lead_options
        ADD COLUMN is_default boolean NOT NULL DEFAULT false,
        ADD COLUMN merged_into text;

      UPDATE lead_options o SET is_default = true
       WHERE o.kind = 'source'
         AND (o.code IN ('KH hội thảo', 'KH thị trường')
              OR EXISTS (SELECT 1 FROM audit_events a
                          WHERE a.tenant_id = o.tenant_id AND a.entity = 'lead_option'
                            AND a.entity_id = o.id::text AND a.action = 'CREATE'
                            AND (a.meta ->> 'bulk') = 'true'));
    `);
  }

  async down(db: QueryRunner): Promise<void> {
    await db.query(`
      ALTER TABLE lead_options DROP COLUMN merged_into, DROP COLUMN is_default;
    `);
  }
}
