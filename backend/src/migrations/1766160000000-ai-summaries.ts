import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Slice 7b-3: a running summary of the older part of a long conversation, so each question sends
 * the summary and the latest turns instead of the whole thread. Pseudonymised like everything
 * that reaches a model (AI-19).
 */
export class AiSummaries1766160000000 implements MigrationInterface {
  name = 'AiSummaries1766160000000';

  async up(db: QueryRunner): Promise<void> {
    await db.query(`
      ALTER TABLE ai_conversations
        ADD COLUMN summary text,
        -- The newest message the summary covers
        ADD COLUMN summary_until timestamptz;
    `);
  }

  async down(db: QueryRunner): Promise<void> {
    await db.query(`
      ALTER TABLE ai_conversations DROP COLUMN summary, DROP COLUMN summary_until;
    `);
  }
}
