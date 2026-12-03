import type { EntityManager } from 'typeorm';
import type { Actor } from '../../../common/rbac.js';
import { rowsOf } from '../../../core/persistence/sql.js';
import { addDays, dayStart } from '../shared/work.rules.js';
import { mine, TASK_COLUMNS } from '../shared/task.queries.js';
import type { TaskRow } from '../shared/task.queries.js';
import type { ListTasksQueryDto } from './task.dto.js';

/**
 * Section 17.14 GET /tasks: the person's own tasks, or every agent's task of the GA (`team`,
 * checked by the caller), filtered as asked.
 */
export function listTasks(
  db: EntityManager,
  actor: Actor,
  tenantId: string,
  query: ListTasksQueryDto,
): Promise<TaskRow[]> {
  const params: unknown[] = [tenantId];
  const where = [`t.tenant_id = $1`];
  if (query.team) where.push(`t.agent_code IS NOT NULL`);
  else where.push(mine(actor, params));
  where.push(`t.status = $${params.push(query.status ?? 'OPEN')}`);
  if (query.dueFrom)
    where.push(`t.due_at >= $${params.push(dayStart(query.dueFrom))}`);
  if (query.dueTo)
    where.push(`t.due_at < $${params.push(dayStart(addDays(query.dueTo, 1)))}`);
  if (query.leadId) where.push(`t.lead_id = $${params.push(query.leadId)}`);
  if (query.clientId)
    where.push(`t.client_id = $${params.push(query.clientId)}`);
  return rowsOf<TaskRow>(
    db,
    `SELECT ${TASK_COLUMNS} FROM tasks t WHERE ${where.join(' AND ')}
          ORDER BY t.due_at, t.id LIMIT 500`,
    params,
  );
}

export async function insertTask(
  db: EntityManager,
  values: {
    tenantId: string;
    clientId?: string;
    agentCode?: string | null;
    title: string;
    dueAt: Date;
    source: 'APP' | 'SIGNAL';
    signal?: string;
    createdBy: string;
  },
): Promise<string> {
  const [task] = await rowsOf<{ id: string }>(
    db,
    `INSERT INTO tasks (tenant_id, client_id, agent_code, title, due_at, status, source, signal,
                          created_by, created_at)
       VALUES ($1, $2, $3, $4, $5, 'OPEN', $6, $7, $8, now()) RETURNING id`,
    [
      values.tenantId,
      values.clientId ?? null,
      values.agentCode ?? null,
      values.title,
      values.dueAt,
      values.source,
      values.signal ?? null,
      values.createdBy,
    ],
  );
  return task.id;
}

/** TASK-2: a task of the GA, locked for the change. */
export async function lockTask(
  db: EntityManager,
  tenantId: string,
  id: string,
): Promise<(TaskRow & { doneBy: string | null }) | undefined> {
  const [task] = await rowsOf<TaskRow & { doneBy: string | null }>(
    db,
    `SELECT ${TASK_COLUMNS}, t.done_by AS "doneBy" FROM tasks t
          WHERE t.tenant_id = $1 AND t.id = $2 FOR UPDATE`,
    [tenantId, id],
  );
  return task;
}

export async function saveTask(
  db: EntityManager,
  tenantId: string,
  id: string,
  next: Pick<TaskRow, 'title' | 'dueAt' | 'status' | 'doneAt'> & {
    doneBy: string | null;
  },
): Promise<void> {
  await db.query(
    `UPDATE tasks SET title = $3, due_at = $4, status = $5, done_at = $6, done_by = $7
          WHERE tenant_id = $1 AND id = $2`,
    [
      tenantId,
      id,
      next.title,
      next.dueAt,
      next.status,
      next.doneAt,
      next.doneBy,
    ],
  );
}
