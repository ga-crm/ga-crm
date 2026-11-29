import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Decided 29/11/2026 (docs/decisions.md): Admin sells too, so Admin uses the AI assistant by default
 * (ai.use), like BM, UM and FC. Each GA's permission matrix gets it for Admin; a GA director can
 * still take it away there (PERM-2).
 */
export class AdminAiUse1765555200000 implements MigrationInterface {
  name = 'AdminAiUse1765555200000';

  async up(db: QueryRunner): Promise<void> {
    await db.query(`
      UPDATE tenant_settings
         SET grants = jsonb_set(grants, '{ADMIN}', (grants -> 'ADMIN') || '["ai.use"]'::jsonb),
             updated_at = now()
       WHERE jsonb_typeof(grants -> 'ADMIN') = 'array'
         AND NOT (grants -> 'ADMIN') ? 'ai.use';
    `);
  }

  /** Whether a GA had given Admin the assistant before is not kept, so it is not taken back. */
  async down(): Promise<void> {}
}
