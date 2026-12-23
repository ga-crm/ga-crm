import type { EntityManager } from 'typeorm';
import { escapeLike, isId } from '../../../common/pagination.js';
import { rowsOf } from '../../../core/persistence/sql.js';
import type { AuditPerson } from '../../audit/audit.api.js';
import type { ActiveUserRow, PrefsRow } from '../../notifications/notifications.api.js';

/*
 * What the modules below users read and write of `users`, registered at start-up by
 * UserHooksService (docs/kien-truc-backend.md, section 6.2): the agent tree (agents), the audit
 * log screen (audit), who receives notifications and their preferences (notifications), the seats
 * of the plan (tenants).
 */

// agents

/** The accounts linked to these agent codes, for the tree screen. */
export async function usersWithCodes(
  db: EntityManager,
  tenantId: string,
  codes: string[],
): Promise<{ id: string; agent_code: string }[]> {
  return (await db.query(
    `SELECT id, agent_code FROM users WHERE tenant_id = $1 AND agent_code = ANY($2::text[])`,
    [tenantId, codes],
  )) as { id: string; agent_code: string }[];
}

/** The agent code of the GA director, when they are on the tree. */
export async function directorAgentCode(
  db: EntityManager,
  tenantId: string,
): Promise<string | null> {
  const [row] = (await db.query(
    `SELECT a.agent_code AS "agentCode"
       FROM agents a
       JOIN users u ON u.tenant_id = a.tenant_id AND u.agent_code = a.agent_code
      WHERE a.tenant_id = $1 AND 'GAD' = ANY (u.roles) AND u.status <> 'ARCHIVED'
      ORDER BY u.created_at
      LIMIT 1`,
    [tenantId],
  )) as { agentCode: string }[];
  return row?.agentCode ?? null;
}

// audit

/**
 * AUD-5, TEN-3: the ids of the people on `db` whose email contains `email` and who hold `role`.
 * No tenant condition: row-level security keeps this tenant's people only, so DLVN staff and other
 * GAs cannot be found this way.
 */
export async function auditPeopleMatching(
  db: EntityManager,
  filter: { email?: string; role?: string },
): Promise<string[]> {
  const params: unknown[] = [];
  const where: string[] = [];
  if (filter.email)
    where.push(
      `person.email LIKE $${params.push(`%${escapeLike(filter.email)}%`)}`,
    );
  if (filter.role) where.push(`$${params.push(filter.role)} = ANY(person.roles)`);
  const rows = await rowsOf<{ id: string }>(
    db,
    `SELECT person.id FROM users person
      ${where.length ? `WHERE ${where.join(' AND ')}` : ''}`,
    params,
  );
  return rows.map((row) => row.id);
}

/** UI-3: names of the people of an audit page. Row-level security: only this tenant's people. */
export function auditPeopleByIds(
  db: EntityManager,
  ids: string[],
): Promise<AuditPerson[]> {
  return db.query(
    `SELECT id, name, email FROM users WHERE id = ANY($1::uuid[])`,
    [ids],
  ) as Promise<AuditPerson[]>;
}

/** TEN-3: which of these ids are DLVN staff (no tenant). Run as the platform role. */
export async function staffIds(
  db: EntityManager,
  ids: string[],
): Promise<string[]> {
  const rows = (await db.query(
    `SELECT id FROM users WHERE id = ANY($1::uuid[]) AND tenant_id IS NULL`,
    [ids],
  )) as { id: string }[];
  return rows.map((row) => row.id);
}

// notifications

/** CMT-5: active users of a GA, by id or by a name / email search. */
export function activeUsersFor(
  db: EntityManager,
  tenantId: string,
  options: { ids?: string[]; q?: string; except?: string; limit?: number },
): Promise<ActiveUserRow[]> {
  const q = options.q?.trim();
  const params: unknown[] = [tenantId];
  const where = [`tenant_id = $1`, `status = 'ACTIVE'`];
  if (options.ids)
    where.push(`id = ANY($${params.push(options.ids.filter(isId))}::uuid[])`);
  if (options.except && isId(options.except))
    where.push(`id <> $${params.push(options.except)}`);
  if (q)
    where.push(
      `(name ILIKE $${params.push(`%${escapeLike(q)}%`)} OR email ILIKE $${params.length})`,
    );
  return rowsOf<ActiveUserRow>(
    db,
    `SELECT id, email, name, tenant_id, roles, agent_code FROM users
      WHERE ${where.join(' AND ')} ORDER BY name LIMIT ${options.limit ?? 200}`,
    params,
  );
}

/** NTF-5: the active users among these ids, with their roles and preferences. */
export function activeRecipients(
  db: EntityManager,
  tenantId: string,
  ids: string[],
): Promise<({ id: string; roles: string[] } & PrefsRow)[]> {
  return rowsOf<{ id: string; roles: string[] } & PrefsRow>(
    db,
    `SELECT id, roles, notification_prefs FROM users
      WHERE tenant_id = $1 AND id = ANY($2::uuid[]) AND status = 'ACTIVE'`,
    [tenantId, ids],
  );
}

/** The active users holding these agent codes (ROLE-2: one per code). */
export function activeUsersByAgent(
  db: EntityManager,
  tenantId: string,
  codes: string[],
): Promise<{ id: string; agent_code: string }[]> {
  return rowsOf<{ id: string; agent_code: string }>(
    db,
    `SELECT id, agent_code FROM users
      WHERE tenant_id = $1 AND agent_code = ANY($2::text[]) AND status = 'ACTIVE'`,
    [tenantId, codes],
  );
}

/** NTF-3: one person's preferences; `lock` holds the row until the transaction ends. */
export function notificationPrefsOf(
  db: EntityManager,
  tenantId: string,
  userId: string,
  lock: boolean,
): Promise<PrefsRow[]> {
  return rowsOf<PrefsRow>(
    db,
    lock
      ? `SELECT notification_prefs FROM users WHERE id = $1 AND tenant_id = $2 FOR UPDATE`
      : `SELECT notification_prefs FROM users WHERE id = $1 AND tenant_id = $2`,
    [userId, tenantId],
  );
}

export async function writeNotificationPrefs(
  db: EntityManager,
  tenantId: string,
  userId: string,
  prefs: Record<string, { inApp?: boolean }>,
): Promise<void> {
  await db.query(
    `UPDATE users SET notification_prefs = $3 WHERE id = $1 AND tenant_id = $2`,
    [userId, tenantId, JSON.stringify(prefs)],
  );
}

// tenants

/** Users that take a seat of the plan: every account that is not archived (USER-9). */
export async function seatsTaken(
  db: EntityManager,
  tenantId: string,
): Promise<number> {
  const [row] = await rowsOf<{ seats: number }>(
    db,
    `SELECT count(*)::int AS seats FROM users WHERE tenant_id = $1 AND status <> 'ARCHIVED'`,
    [tenantId],
  );
  return row.seats;
}
