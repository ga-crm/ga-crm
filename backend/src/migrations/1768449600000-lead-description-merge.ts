import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Decided 17/12/2026 (owner): "Tư vấn" (`progress_note`) merges into "Mô tả khách hàng"
 * (`description`), so a lead has one text about the customer, the one its page shows. A lead
 * whose description is blank takes the advice note as it is; a lead with both keeps its description
 * first, then the advice note on a new paragraph. Nothing is cut: a text longer than the 2000
 * characters the API now accepts stays, and is shortened only when someone changes it.
 */
export class LeadDescriptionMerge1768449600000 implements MigrationInterface {
  name = 'LeadDescriptionMerge1768449600000';

  async up(db: QueryRunner): Promise<void> {
    await db.query(`
      UPDATE leads
         SET description = CASE
               WHEN NULLIF(btrim(description), '') IS NULL THEN btrim(progress_note)
               ELSE description || E'\\n\\n' || btrim(progress_note)
             END
       WHERE NULLIF(btrim(progress_note), '') IS NOT NULL
         AND btrim(progress_note) IS DISTINCT FROM btrim(description)
    `);
    await db.query(`ALTER TABLE leads DROP COLUMN progress_note`);
  }

  async down(db: QueryRunner): Promise<void> {
    // The two texts cannot be told apart again: the merged text stays in the description
    await db.query(`ALTER TABLE leads ADD COLUMN progress_note text`);
  }
}
