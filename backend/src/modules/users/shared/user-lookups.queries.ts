import type { EntityManager } from 'typeorm';
import { Role } from '../../../common/rbac.js';
import { rowsOf } from '../../../core/persistence/sql.js';

/*
 * The look-ups other modules make on `users` (docs/kien-truc-backend.md, section 6.3, rule 2):
 * names, statuses and the active people of a GA, member numbers and last-seen times. Exported
 * through users.api.ts; each takes the caller's `db`, so it runs in the caller's transaction and
 * row-level security scope. One call answers a whole list of ids.
 */

/** The names of these users of the GA. */
export function userNames(
  db: EntityManager,
  tenantId: string,
  ids: readonly (string | null)[],
): Promise<{ id: string; name: string }[]> {
  return rowsOf<{ id: string; name: string }>(
    db,
    `SELECT id, name FROM users WHERE tenant_id = $1 AND id = ANY($2::uuid[])`,
    [tenantId, ids],
  );
}

/** The status of these people, if they are in the GA. */
export function userStatuses(
  db: EntityManager,
  tenantId: string,
  ids: readonly string[],
): Promise<{ id: string; status: string }[]> {
  return rowsOf(
    db,
    `SELECT id, status FROM users WHERE tenant_id = $1 AND id = ANY($2::uuid[])`,
    [tenantId, ids],
  );
}

/** Whether a user of this GA has this id. */
export async function userExists(
  db: EntityManager,
  tenantId: string,
  id: string,
): Promise<boolean> {
  const [user] = await rowsOf<{ id: string }>(
    db,
    `SELECT id FROM users WHERE tenant_id = $1 AND id = $2`,
    [tenantId, id],
  );
  return !!user;
}

/** The active users of the GA holding one of these roles, but `exceptId`. */
export function activeUserIdsWithRoles(
  db: EntityManager,
  tenantId: string,
  exceptId: string,
  roles: readonly string[],
): Promise<{ id: string }[]> {
  return rowsOf<{ id: string }>(
    db,
    `SELECT id FROM users
      WHERE tenant_id = $1 AND status = 'ACTIVE' AND roles && $3::text[] AND id <> $2`,
    [tenantId, exceptId, roles],
  );
}

/** The active users of the GA, by name, with their email (pickers). */
export function activeUsersByName(
  db: EntityManager,
  tenantId: string,
): Promise<{ id: string; name: string; email: string }[]> {
  return rowsOf<{ id: string; name: string; email: string }>(
    db,
    `SELECT id, name, email FROM users
          WHERE tenant_id = $1 AND status = 'ACTIVE'
          ORDER BY name`,
    [tenantId],
  );
}

/** K1: active people of the GA other than the actor, matching `search` (a LIKE pattern) if given. */
export function colleagues(
  db: EntityManager,
  tenantId: string,
  actorId: string,
  search: string | null,
): Promise<
  { id: string; name: string; email: string; agent_code: string | null }[]
> {
  return rowsOf(
    db,
    `SELECT id, name, email, agent_code FROM users
      WHERE tenant_id = $1 AND status = 'ACTIVE' AND id <> $2
        AND ($3::text IS NULL OR name ILIKE $3 OR email ILIKE $3 OR agent_code ILIKE $3)
      ORDER BY name LIMIT 20`,
    [tenantId, actorId, search],
  );
}

/** An active user as `actorOf` takes it. */
export interface ActiveUserRow {
  id: string;
  email: string;
  name: string;
  roles: string[];
  agentCode: string | null;
}

/** One active user of the GA, if this id is one. */
export async function activeUser(
  db: EntityManager,
  tenantId: string,
  id: string,
): Promise<ActiveUserRow | undefined> {
  const [user] = await rowsOf<ActiveUserRow>(
    db,
    `SELECT id, email, name, roles, agent_code AS "agentCode" FROM users
          WHERE tenant_id = $1 AND id = $2 AND status = 'ACTIVE'`,
    [tenantId, id],
  );
  return user;
}

/** Every active user of the GA. */
export function activeUsers(
  db: EntityManager,
  tenantId: string,
): Promise<ActiveUserRow[]> {
  return rowsOf<ActiveUserRow>(
    db,
    `SELECT id, email, name, roles, agent_code AS "agentCode" FROM users
          WHERE tenant_id = $1 AND status = 'ACTIVE'`,
    [tenantId],
  );
}

/** Accounts of the GA that can sign in now. */
export async function countActiveUsers(
  db: EntityManager,
  tenantId: string,
): Promise<number> {
  const [{ n }] = await rowsOf<{ n: number }>(
    db,
    `SELECT count(*)::int AS n FROM users WHERE tenant_id = $1 AND status = 'ACTIVE'`,
    [tenantId],
  );
  return n;
}

export interface TenantUserStats {
  tenant_id: string;
  users: number;
  last_activity_at: Date | null;
}

/** TENANT-4: seats taken and last sign-in of each of these GAs. Run as the platform role. */
export function tenantUserStats(
  db: EntityManager,
  tenantIds: string[],
): Promise<TenantUserStats[]> {
  return rowsOf<TenantUserStats>(
    db,
    // Section 5.2: an archived account no longer takes a seat
    `SELECT tenant_id, count(*)::int AS users, max(last_login_at) AS last_activity_at
       FROM users WHERE tenant_id = ANY($1::uuid[]) AND status <> 'ARCHIVED'
      GROUP BY tenant_id`,
    [tenantIds],
  );
}

/** Whether the first Platform Admin exists yet. Run as the platform role. */
export async function platformAdminExists(db: EntityManager): Promise<boolean> {
  const [row] = await rowsOf<{ found: boolean }>(
    db,
    `SELECT EXISTS (SELECT 1 FROM users WHERE $1 = ANY(roles)) AS found`,
    [Role.PlatformAdmin],
  );
  return row.found;
}

/** Member number and user id of everyone in the GA (presence bitmaps). */
export function memberNumbers(
  db: EntityManager,
  tenantId: string,
): Promise<{ id: string; member_no: number }[]> {
  return rowsOf(db, `SELECT id, member_no FROM users WHERE tenant_id = $1`, [
    tenantId,
  ]);
}

/** The member numbers of these users of the GA. */
export function memberNumbersOf(
  db: EntityManager,
  tenantId: string,
  ids: readonly string[],
): Promise<{ id: string; member_no: number | null }[]> {
  return rowsOf(
    db,
    `SELECT id, member_no FROM users WHERE tenant_id = $1 AND id = ANY($2::uuid[])`,
    [tenantId, ids],
  );
}

/** The stored last-seen time of these users of the GA; users of another GA are not found (TEN-7). */
export function storedLastSeen(
  db: EntityManager,
  tenantId: string,
  userIds: string[],
): Promise<
  { id: string; member_no: number | null; last_seen_at: Date | null }[]
> {
  return rowsOf(
    db,
    // Signing in counts as being active, so people seen before last_seen_at existed still have a time
    `SELECT id, member_no, greatest(last_seen_at, last_login_at) AS last_seen_at
       FROM users WHERE tenant_id = $1 AND id = ANY($2::uuid[])`,
    [tenantId, userIds],
  );
}

/** K5: copies last-seen times (epoch ms by member number) to users.last_seen_at, never moving them back. */
export async function saveLastSeen(
  db: EntityManager,
  tenantId: string,
  pairs: [number, number][],
): Promise<void> {
  await db.query(
    `UPDATE users u SET last_seen_at = greatest(u.last_seen_at, to_timestamp(s.at / 1000.0))
       FROM unnest($2::int[], $3::bigint[]) AS s(no, at)
      WHERE u.tenant_id = $1 AND u.member_no = s.no`,
    [tenantId, pairs.map(([no]) => no), pairs.map(([, at]) => at)],
  );
}
