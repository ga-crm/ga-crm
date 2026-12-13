import type { EntityManager } from 'typeorm';
import type { Actor } from '../../../common/rbac.js';
import { rowsOf } from '../../../core/persistence/sql.js';
import type { Task } from './task.entities.js';

export type TaskRow = Pick<
  Task,
  | 'id'
  | 'leadId'
  | 'clientId'
  | 'signal'
  | 'agentCode'
  | 'title'
  | 'dueAt'
  | 'status'
  | 'source'
  | 'doneAt'
  | 'createdBy'
>;

/** The columns of a task as the services use them. */
export const TASK_COLUMNS = `t.id, t.lead_id AS "leadId", t.client_id AS "clientId", t.signal,
  t.agent_code AS "agentCode", t.title, t.due_at AS "dueAt", t.status, t.source,
  t.done_at AS "doneAt", t.created_by AS "createdBy"`;

/**
 * TASK-1: the person's own tasks: those of their agent code, and their personal ones. Adds its
 * values to `params` and returns the condition on alias `t`.
 */
export function mine(actor: Actor, params: unknown[]): string {
  const personal = `(t.lead_id IS NULL AND t.client_id IS NULL AND t.created_by = $${params.push(actor.id)})`;
  return actor.agentCode
    ? `(t.agent_code = $${params.push(actor.agentCode)} OR ${personal})`
    : personal;
}

/** TASK-5: the person's open tasks due before `before` (today's and the late ones). */
export function openTasksDueBefore(
  db: EntityManager,
  actor: Actor,
  tenantId: string,
  before: Date,
): Promise<TaskRow[]> {
  const params: unknown[] = [tenantId, before];
  return rowsOf<TaskRow>(
    db,
    `SELECT ${TASK_COLUMNS} FROM tasks t
          WHERE t.tenant_id = $1 AND t.status = 'OPEN' AND t.due_at < $2 AND ${mine(actor, params)}
          ORDER BY t.due_at, t.id LIMIT 100`,
    params,
  );
}

/** TASK-6: the person's tasks between two instants, cancelled ones left out. */
export function tasksBetween(
  db: EntityManager,
  actor: Actor,
  tenantId: string,
  start: Date,
  end: Date,
): Promise<TaskRow[]> {
  const params: unknown[] = [tenantId, start, end];
  return rowsOf<TaskRow>(
    db,
    `SELECT ${TASK_COLUMNS} FROM tasks t
        WHERE t.tenant_id = $1 AND t.status <> 'CANCELLED' AND t.due_at >= $2 AND t.due_at < $3
          AND ${mine(actor, params)}
        ORDER BY t.due_at, t.id LIMIT 1000`,
    params,
  );
}

/** Decided 09/12/2026: how many open tasks an agent removed from the tree holds. */
export async function openTaskCount(
  db: EntityManager,
  tenantId: string,
  code: string,
  done = false,
): Promise<number> {
  const [row] = await rowsOf<{ count: number }>(
    db,
    `SELECT count(*)::int AS count FROM tasks
      WHERE tenant_id = $1 AND agent_code = $2 AND ($3 OR status = 'OPEN')`,
    [tenantId, code, done],
  );
  return row?.count ?? 0;
}

/**
 * Decided 09/12/2026: the open tasks of a removed agent go to the GA director. With `done`, the
 * finished ones go too (an account's code changed, decided 13/12/2026).
 */
export async function moveOpenTasks(
  db: EntityManager,
  tenantId: string,
  from: string,
  to: string,
  done = false,
): Promise<number> {
  const moved = await rowsOf<{ id: string }>(
    db,
    `UPDATE tasks SET agent_code = $3
      WHERE tenant_id = $1 AND agent_code = $2 AND ($4 OR status = 'OPEN') RETURNING id`,
    [tenantId, from, to, done],
  );
  return moved.length;
}
