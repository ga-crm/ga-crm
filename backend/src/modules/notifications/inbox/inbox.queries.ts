import type { EntityManager } from 'typeorm';
import { isId } from '../../../common/pagination.js';
import { rowsOf } from '../../../core/persistence/sql.js';
import { Notification } from '../shared/notification.entities.js';
import { groupOf, typesOf } from '../shared/notification.rules.js';
import type {
  NoticeData,
  NoticeGroup,
  NotificationType,
} from '../shared/notification.rules.js';

/**
 * Section 17.12: one person's notifications, newest first. `hidden` are the events their role is
 * not told of (decided 23/12/2026), so what was sent before that day leaves the list and the counts.
 */
export function notificationPage(
  db: EntityManager,
  tenantId: string,
  userId: string,
  hidden: readonly NotificationType[],
  query: {
    page: number;
    pageSize: number;
    unreadOnly?: boolean;
    group?: NoticeGroup;
  },
): Promise<[Notification[], number]> {
  const builder = db
    .getRepository(Notification)
    .createQueryBuilder('item')
    .where('item.tenantId = :tenantId AND item.userId = :userId', {
      tenantId,
      userId,
    });
  if (hidden.length > 0)
    builder.andWhere('item.type <> ALL(:hidden::text[])', {
      hidden: [...hidden],
    });
  if (query.unreadOnly) builder.andWhere('item.readAt IS NULL');
  if (query.group)
    builder.andWhere('item.type IN (:...types)', {
      types: typesOf(query.group),
    });
  return builder
    .orderBy('item.createdAt', 'DESC')
    .addOrderBy('item.id', 'DESC')
    .skip((query.page - 1) * query.pageSize)
    .take(query.pageSize)
    .getManyAndCount();
}

export async function unreadCount(
  db: EntityManager,
  tenantId: string,
  userId: string,
  hidden: readonly NotificationType[],
): Promise<number> {
  const [row] = await rowsOf<{ n: number }>(
    db,
    `SELECT count(*)::int AS n FROM notifications
      WHERE tenant_id = $1 AND user_id = $2 AND read_at IS NULL
        AND type <> ALL($3::text[])`,
    [tenantId, userId, hidden],
  );
  return row.n;
}

/** Decided 16/12/2026 (owner): the unread notices of each group, for the filter. */
export async function unreadByGroup(
  db: EntityManager,
  tenantId: string,
  userId: string,
  hidden: readonly NotificationType[],
): Promise<Record<NoticeGroup, number>> {
  const rows = await rowsOf<{ type: string; n: number }>(
    db,
    `SELECT type, count(*)::int AS n FROM notifications
      WHERE tenant_id = $1 AND user_id = $2 AND read_at IS NULL
        AND type <> ALL($3::text[])
      GROUP BY type`,
    [tenantId, userId, hidden],
  );
  const counts: Record<NoticeGroup, number> = {
    sales: 0,
    work: 0,
    team: 0,
    review: 0,
    comms: 0,
  };
  for (const row of rows) counts[groupOf(row.type)] += row.n;
  return counts;
}

/** Marks some of one person's notifications read, or all of them; others' ids match nothing. */
export async function markRead(
  db: EntityManager,
  tenantId: string,
  userId: string,
  target: { all?: boolean; ids?: string[] },
): Promise<void> {
  await db.query(
    `UPDATE notifications SET read_at = now()
      WHERE tenant_id = $1 AND user_id = $2 AND read_at IS NULL
        ${target.all ? '' : 'AND id = ANY($3::uuid[])'}`,
    target.all ? [tenantId, userId] : [tenantId, userId, target.ids],
  );
}

/**
 * NTF-4: names are read when the list is shown, not stored, so a lead or client removed later
 * does not linger in old notifications. Keyed `<field>:<id>`.
 */
export async function subjectNames(
  db: EntityManager,
  tenantId: string,
  items: { data?: NoticeData }[],
): Promise<Map<string, string>> {
  const ids = (field: string) => [
    ...new Set(
      items.flatMap((item) =>
        typeof item.data?.[field] === 'string'
          ? [item.data[field] as string]
          : [],
      ),
    ),
  ];
  const result = new Map<string, string>();
  const look = async (
    table: string,
    field: string,
    keyColumn: string,
    label: string,
    values: string[],
    cast: 'uuid' | 'text',
  ) => {
    const valid = cast === 'uuid' ? values.filter(isId) : values;
    if (valid.length === 0) return;
    const rows = await rowsOf<{ key: string; label: string | null }>(
      db,
      `SELECT ${keyColumn}::text AS key, ${label} AS label FROM ${table}
        WHERE tenant_id = $1 AND ${keyColumn} = ANY($2::${cast}[])`,
      [tenantId, valid],
    );
    for (const row of rows) result.set(`${field}:${row.key}`, row.label ?? '');
  };
  // One after another: a transaction is one connection, which runs one query at a time
  await look('leads', 'leadId', 'id', 'full_name', ids('leadId'), 'uuid');
  await look('tasks', 'taskId', 'id', 'title', ids('taskId'), 'uuid');
  await look('users', 'userId', 'id', 'name', ids('userId'), 'uuid');
  // Decided 15/12/2026: who wrote the comment a TEAM_COMMENT is about
  await look('users', 'authorId', 'id', 'name', ids('authorId'), 'uuid');
  // A chat notice names its group; a one-to-one one names the other person (userId)
  await look(
    'conversations',
    'conversationId',
    'id',
    'title',
    ids('conversationId'),
    'uuid',
  );
  await look('clients', 'clientId', 'id', 'name', ids('clientId'), 'uuid');
  return result;
}

/**
 * Decided 16/12/2026 (owner): the leads or clients one of this person's own notices is about, for
 * the list it opens. Null when the notice is someone else's, missing, or names none.
 */
export async function noticeRecords(
  db: EntityManager,
  tenantId: string,
  userId: string,
  noticeId: string,
): Promise<string[] | null> {
  if (!isId(noticeId)) return null;
  const [row] = await rowsOf<{ ids: string[] }>(
    db,
    `SELECT ARRAY(SELECT jsonb_array_elements_text(data->'ids')) AS ids
       FROM notifications
      WHERE tenant_id = $1 AND user_id = $2 AND id = $3
        AND jsonb_typeof(data->'ids') = 'array'`,
    [tenantId, userId, noticeId],
  );
  return row ? row.ids.filter(isId) : null;
}
