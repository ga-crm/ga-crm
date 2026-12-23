import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Field review of 22/12/2026 (docs/danh-gia-field-erd.md, "Bỏ được ngay"), step 1 of 2: the code
 * stops reading and writing these, the columns stay. Nothing a user sees changes.
 *
 * - `idempotency_keys`: never read or written; section 17.1 puts the keys in Redis when built.
 * - `users.version`: nothing raises or checks it.
 * - `lead_options.is_final`: the "final interest" lock (LEAD-14) was dropped on 20/12/2026.
 * - `applications.holder_name_norm`: written by the import, never searched (the name search reads
 *   `policies.holder_name_norm`). No longer written, so it may be empty.
 * - `leads.assignee_seen_at`: always set and cleared with `assignee_viewed_at` (LEAD-25), which
 *   now answers "new to the agent" alone.
 * - `success_activities.customer_phone`: a customer's raw number kept only to work out
 *   `phone_key` (IMP-32), outside the contact masking of CLAUDE.md rule 3. The import still reads
 *   the cell to make the key; it no longer stores it.
 * - `success_activities.duration_seconds`: the end minus the start, never read.
 *
 * Expand and contract (docs/thiet-ke-he-thong.md, migrations): a deploy migrates before it
 * restarts the API and goes back to the previous release when the new one fails its health check,
 * and the previous release still reads these columns. They are dropped by a later migration once
 * this release is live everywhere (step 2, docs/backlog-schema.md).
 */
export class StopUsingUnusedColumns1769400000000 implements MigrationInterface {
  name = 'StopUsingUnusedColumns1769400000000';

  async up(db: QueryRunner): Promise<void> {
    // A lead seen but never opened keeps counting as seen, as before
    await db.query(`
      UPDATE leads SET assignee_viewed_at = assignee_seen_at
       WHERE assignee_viewed_at IS NULL AND assignee_seen_at IS NOT NULL`);
    await db.query(
      `ALTER TABLE applications ALTER COLUMN holder_name_norm DROP NOT NULL`,
    );
  }

  async down(db: QueryRunner): Promise<void> {
    // Rows written by this release have no norm: rebuild it roughly (upper case of the name)
    await db.query(`
      UPDATE applications SET holder_name_norm = upper(holder_name)
       WHERE holder_name_norm IS NULL`);
    await db.query(
      `ALTER TABLE applications ALTER COLUMN holder_name_norm SET NOT NULL`,
    );
  }
}
