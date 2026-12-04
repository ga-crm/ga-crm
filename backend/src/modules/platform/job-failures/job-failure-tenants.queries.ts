import type { EntityManager } from 'typeorm';
import { rowsOf } from '../../../core/persistence/sql.js';
import type { JobFailureTenantDto } from './job-failures.dto.js';

/**
 * The public name and code of the GAs a page of failed jobs worked for, in one statement
 * (published columns of `tenants`, docs/kien-truc-backend.md section 6.3). Platform connection.
 */
export async function tenantLabels(
  db: EntityManager,
  ids: readonly string[],
): Promise<Map<string, JobFailureTenantDto>> {
  if (ids.length === 0) return new Map();
  const rows = await rowsOf<JobFailureTenantDto>(
    db,
    `SELECT t.id, t.name, t.ga_code AS "gaCode" FROM tenants t WHERE t.id = ANY($1::uuid[])`,
    [ids],
  );
  return new Map(rows.map((row) => [row.id, row]));
}
