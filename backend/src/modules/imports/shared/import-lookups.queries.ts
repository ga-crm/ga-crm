import type { EntityManager } from 'typeorm';
import type { Scope } from '../../../common/rbac.js';
import { rowsOf } from '../../../core/persistence/sql.js';

/**
 * Reads of `imports` that lower modules ask for through a hook (docs/kien-truc-backend.md, section
 * 6.2); ImportHooksService registers them at start-up.
 */

/** CUS-15: the names of the files a change came from (ImportFilesService of clients). */
export function importFileNames(
  db: EntityManager,
  scope: Scope,
  importIds: readonly string[],
): Promise<{ id: string; file_name: string }[]> {
  return rowsOf<{ id: string; file_name: string }>(
    db,
    `SELECT id, file_name FROM imports WHERE tenant_id = $1 AND id = ANY($2::uuid[])`,
    [scope.tenantId, importIds],
  );
}

/** Section 16.2: each agent code's last committed Success upload (for work's "Hôm nay"). */
export async function lastSuccessUploads(
  db: EntityManager,
  tenantId: string,
): Promise<Map<string, Date>> {
  const rows = await rowsOf<{ agent_code: string; at: Date }>(
    db,
    `SELECT agent_code, max(committed_at) AS at FROM imports
            WHERE tenant_id = $1 AND kind = 'SUCCESS' AND status = 'COMMITTED'
              AND agent_code IS NOT NULL
            GROUP BY agent_code`,
    [tenantId],
  );
  return new Map(rows.map((row) => [row.agent_code, row.at]));
}
