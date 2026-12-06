import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Decided 04/12/2026 (docs/decisions.md): Admin holds what the GA director holds, apart from the
 * director's own setups, so it leaves the permission matrix as the director did on 27/11/2026. Leads
 * are assigned by the director and Admin only, so line managers lose `leads.assign_line`. Rights
 * are worked out on every request, so no session needs to end.
 */
export class AdminRunsGa1767024000000 implements MigrationInterface {
  name = 'AdminRunsGa1767024000000';

  async up(db: QueryRunner): Promise<void> {
    await db.query(`
      UPDATE tenant_settings
         SET grants = (grants - 'ADMIN')
               || jsonb_build_object(
                    'BM', coalesce(grants -> 'BM', '[]'::jsonb) - 'leads.assign_line',
                    'UM', coalesce(grants -> 'UM', '[]'::jsonb) - 'leads.assign_line'),
             updated_at = now()
       WHERE grants ? 'ADMIN'
          OR coalesce(grants -> 'BM', '[]'::jsonb) ? 'leads.assign_line'
          OR coalesce(grants -> 'UM', '[]'::jsonb) ? 'leads.assign_line';
    `);
  }

  /** The matrix row of Admin comes back with the grants it had by default before; line managers get assigning back. */
  async down(db: QueryRunner): Promise<void> {
    await db.query(`
      UPDATE tenant_settings
         SET grants = grants
               || jsonb_build_object(
                    'ADMIN', '["users.manage","agents.view_all","agents.edit_tree","imports.upload","imports.agent_tree","imports.tenant_wide","imports.view_all","leads.manage","leads.import","campaigns.manage","reports.view_all","catalog.manage","ai.use"]'::jsonb,
                    'BM', coalesce(grants -> 'BM', '[]'::jsonb) || '["leads.assign_line"]'::jsonb,
                    'UM', coalesce(grants -> 'UM', '[]'::jsonb) || '["leads.assign_line"]'::jsonb),
             updated_at = now()
       WHERE NOT grants ? 'ADMIN';
    `);
  }
}
