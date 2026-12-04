import type { EntityManager } from 'typeorm';

/*
 * A read joining the tree to the published columns of `users` (docs/kien-truc-backend.md, section
 * 6.3, rule 3). What else the tree needs of accounts comes from users through AgentAccountsService.
 */

/** AGT-7: of these users, the ones whose account is active and whose agent is still working. */
export async function workingUserIds(
  db: EntityManager,
  tenantId: string,
  userIds: string[],
  stopped: string,
): Promise<{ id: string }[]> {
  return (await db.query(
    `SELECT u.id FROM users u JOIN agents a
        ON a.tenant_id = u.tenant_id AND a.agent_code = u.agent_code
      WHERE u.tenant_id = $1 AND u.id = ANY($2::uuid[]) AND u.status = 'ACTIVE'
        AND a.status <> $3 AND a.end_date IS NULL`,
    [tenantId, userIds, stopped],
  )) as { id: string }[];
}
