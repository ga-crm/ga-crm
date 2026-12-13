import type { EntityManager, QueryDeepPartialEntity } from 'typeorm';
import { insertRows } from '../../../core/persistence/upsert.js';
import { Task } from './task.entities.js';

/**
 * The tasks of a lead, as the leads module needs them. leads sits below this module, so it
 * declares what it needs (TaskStore in leads.api.ts) and TaskHooksService registers these
 * functions at start-up (docs/kien-truc-backend.md, section 6.2).
 */

/** LEAD-22: the automatic contact tasks of these leads end with a reassignment. */
export async function cancelAutoAssignTasks(
  db: EntityManager,
  tenantId: string,
  leadIds: string[],
): Promise<void> {
  await db.query(
    `UPDATE tasks SET status = 'CANCELLED'
        WHERE tenant_id = $1 AND lead_id = ANY($2::uuid[]) AND source = 'AUTO_ASSIGN' AND status = 'OPEN'`,
    [tenantId, leadIds],
  );
}

/**
 * Decided 13/12/2026 (owner): each agent manages only their own data, so a reassigned lead's open
 * tasks (next action, appointment) go to its new agent; the old agent no longer sees them, nor the
 * lead's name, in their tasks, day and calendar. Done and cancelled tasks stay as the work of whoever
 * did them.
 */
export async function handOverOpenTasks(
  db: EntityManager,
  tenantId: string,
  leadIds: string[],
  agentCode: string,
): Promise<void> {
  if (leadIds.length === 0) return;
  await db.query(
    `UPDATE tasks SET agent_code = $3
        WHERE tenant_id = $1 AND lead_id = ANY($2::uuid[]) AND status = 'OPEN'
          AND agent_code IS DISTINCT FROM $3`,
    [tenantId, leadIds, agentCode],
  );
}

/** Decided 27/11/2026: a lead back in the pool takes its agent's open tasks with it. */
export async function cancelOpenTasks(
  db: EntityManager,
  tenantId: string,
  leadIds: string[],
): Promise<void> {
  await db.query(
    `UPDATE tasks SET status = 'CANCELLED'
        WHERE tenant_id = $1 AND lead_id = ANY($2::uuid[]) AND status = 'OPEN'`,
    [tenantId, leadIds],
  );
}

export async function insertTasks(
  db: EntityManager,
  rows: QueryDeepPartialEntity<Task> | QueryDeepPartialEntity<Task>[],
): Promise<void> {
  await db.getRepository(Task).insert(rows);
}

/** The contact tasks of an import, a chunk per statement. */
export async function insertTaskRows(
  db: EntityManager,
  rows: Partial<Task>[],
): Promise<void> {
  await insertRows(db, Task, rows);
}

/** LEAD-31: a new next action replaces the open task of the one before. */
export async function cancelNextActionTasks(
  db: EntityManager,
  tenantId: string,
  leadId: string,
): Promise<void> {
  await db.query(
    `UPDATE tasks SET status = 'CANCELLED'
                WHERE tenant_id = $1 AND lead_id = $2 AND source = 'NEXT_ACTION' AND status = 'OPEN'`,
    [tenantId, leadId],
  );
}

/** The first contact recorded closes the automatic contact task. */
export async function completeAutoAssignTasks(
  db: EntityManager,
  tenantId: string,
  leadId: string,
  doneAt: Date,
  doneBy: string,
): Promise<void> {
  await db.query(
    `UPDATE tasks SET status = 'DONE', done_at = $3, done_by = $4
          WHERE tenant_id = $1 AND lead_id = $2 AND source = 'AUTO_ASSIGN' AND status = 'OPEN'`,
    [tenantId, leadId, doneAt, doneBy],
  );
}

/** The lead page: its tasks except the cancelled ones, soonest first. */
export function tasksOfLead(
  db: EntityManager,
  owned: { tenantId: string; leadId: string },
): Promise<Task[]> {
  return db
    .getRepository(Task)
    .createQueryBuilder('task')
    .where('task.tenantId = :tenantId AND task.leadId = :leadId', owned)
    .andWhere(`task.status <> 'CANCELLED'`)
    .orderBy('task.dueAt', 'ASC')
    .addOrderBy('task.id', 'ASC')
    .getMany();
}

export function saveTask(
  db: EntityManager,
  values: Partial<Task>,
): Promise<Task> {
  return db.getRepository(Task).save(db.getRepository(Task).create(values));
}

export function findLeadTask(
  db: EntityManager,
  where: { id: string; tenantId: string; leadId: string },
): Promise<Task | null> {
  return db.getRepository(Task).findOneBy(where);
}

export async function updateTask(
  db: EntityManager,
  id: string,
  patch: Partial<Task>,
): Promise<void> {
  await db.getRepository(Task).update({ id }, patch);
}

/** LEAD-40: the open tasks of a deleted lead stop with it; a restore reopens them. */
export async function suspendLeadTasks(
  db: EntityManager,
  tenantId: string,
  leadId: string,
): Promise<void> {
  await db.query(
    `UPDATE tasks SET status = 'CANCELLED', suspended_by_delete = true
          WHERE tenant_id = $1 AND lead_id = $2 AND status = 'OPEN'`,
    [tenantId, leadId],
  );
}

export async function reopenSuspendedTasks(
  db: EntityManager,
  tenantId: string,
  leadId: string,
): Promise<void> {
  await db.query(
    `UPDATE tasks SET status = 'OPEN', suspended_by_delete = NULL
          WHERE tenant_id = $1 AND lead_id = $2 AND suspended_by_delete`,
    [tenantId, leadId],
  );
}

/** PDP-6: task titles are written by people ("Gọi chị Lan"). */
export async function eraseTaskTitles(
  db: EntityManager,
  owned: string[],
): Promise<void> {
  await db.query(
    `UPDATE tasks SET title = '' WHERE tenant_id = $1 AND lead_id = $2`,
    owned,
  );
}

/** LEAD-41: the merged lead's automatic contact task has no purpose now. */
export async function cancelAutoAssignTask(
  db: EntityManager,
  tenantId: string,
  leadId: string,
): Promise<void> {
  await db.query(
    `UPDATE tasks SET status = 'CANCELLED'
          WHERE tenant_id = $1 AND lead_id = $2 AND source = 'AUTO_ASSIGN' AND status = 'OPEN'`,
    [tenantId, leadId],
  );
}

/** LEAD-41: `move` is [tenant, merged lead, kept lead]; the tasks go to the kept lead's agent. */
export async function moveTasks(
  db: EntityManager,
  move: string[],
  agentCode: string | null,
): Promise<void> {
  await db.query(
    `UPDATE tasks SET lead_id = $3, agent_code = coalesce($4, agent_code)
          WHERE tenant_id = $1 AND lead_id = $2`,
    [...move, agentCode],
  );
}

/** Decided 11/12/2026: tasks per lead, or per client (only those not also on a lead). */
export async function taskCounts(
  db: EntityManager,
  tenantId: string,
  of: 'lead' | 'client',
  ids: readonly string[],
): Promise<Map<string, number>> {
  if (ids.length === 0) return new Map();
  const rows = (await db.query(
    of === 'lead'
      ? `SELECT lead_id AS id, count(*)::int AS n FROM tasks
          WHERE tenant_id = $1 AND lead_id = ANY($2::uuid[]) GROUP BY lead_id`
      : `SELECT client_id AS id, count(*)::int AS n FROM tasks
          WHERE tenant_id = $1 AND client_id = ANY($2::uuid[]) AND lead_id IS NULL
          GROUP BY client_id`,
    [tenantId, ids],
  )) as { id: string; n: number }[];
  return new Map(rows.map((row) => [row.id, row.n]));
}

/** Decided 11/12/2026: a deleted client's tasks go; one also on a lead stays with the lead. */
export async function releaseClientTasks(
  db: EntityManager,
  tenantId: string,
  clientIds: readonly string[],
): Promise<void> {
  if (clientIds.length === 0) return;
  await db.query(
    `UPDATE tasks SET client_id = NULL
      WHERE tenant_id = $1 AND client_id = ANY($2::uuid[]) AND lead_id IS NOT NULL`,
    [tenantId, clientIds],
  );
  await db.query(
    `DELETE FROM tasks WHERE tenant_id = $1 AND client_id = ANY($2::uuid[])`,
    [tenantId, clientIds],
  );
}
