import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Decided 18/12/2026 (owner): a member deletes a conversation on their side only, as Facebook does.
 * Their history cut-off (`joined_seq`) moves to the last message and `cleared_seq` hides the
 * conversation from their list until a newer message arrives. The messages stay for the others and
 * for the GA head's review (K3).
 */
export class ChatClear1768708800000 implements MigrationInterface {
  name = 'ChatClear1768708800000';

  async up(db: QueryRunner): Promise<void> {
    await db.query(
      `ALTER TABLE conversation_members ADD COLUMN cleared_seq bigint`,
    );
  }

  async down(db: QueryRunner): Promise<void> {
    await db.query(`ALTER TABLE conversation_members DROP COLUMN cleared_seq`);
  }
}
