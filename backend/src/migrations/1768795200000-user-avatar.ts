import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Decided 18/12/2026 (owner): a person sets their own photo, shown round. The object storage keeps
 * one 256 px WebP per person; `avatar_at` changes with each photo, so browsers fetch the new one.
 */
export class UserAvatar1768795200000 implements MigrationInterface {
  name = 'UserAvatar1768795200000';

  async up(db: QueryRunner): Promise<void> {
    await db.query(
      `ALTER TABLE users ADD COLUMN avatar_key text, ADD COLUMN avatar_at timestamptz`,
    );
  }

  async down(db: QueryRunner): Promise<void> {
    await db.query(
      `ALTER TABLE users DROP COLUMN avatar_key, DROP COLUMN avatar_at`,
    );
  }
}
