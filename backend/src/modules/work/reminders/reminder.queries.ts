import type { EntityManager } from 'typeorm';
import { rowsOf } from '../../../core/persistence/sql.js';

/** A task as the reminder rounds read it. */
export interface ReminderTask {
  id: string;
  agentCode: string | null;
  leadId: string | null;
  clientId: string | null;
  createdBy: string;
  dueAt: Date;
}

const TASK_ROW = `id, agent_code AS "agentCode", lead_id AS "leadId", client_id AS "clientId",
  created_by AS "createdBy", due_at AS "dueAt"`;

/** TASK-7: open tasks whose due time fell in (`from`, `to`]. */
export function tasksComingDue(
  db: EntityManager,
  tenantId: string,
  from: Date,
  to: Date,
): Promise<ReminderTask[]> {
  return rowsOf<ReminderTask>(
    db,
    `SELECT ${TASK_ROW} FROM tasks
          WHERE tenant_id = $1 AND status = 'OPEN' AND due_at > $2 AND due_at <= $3`,
    [tenantId, from, to],
  );
}

/** TASK-7: open tasks due before an instant. */
export function openTasksBefore(
  db: EntityManager,
  tenantId: string,
  before: Date,
): Promise<ReminderTask[]> {
  return rowsOf<ReminderTask>(
    db,
    `SELECT ${TASK_ROW} FROM tasks
          WHERE tenant_id = $1 AND status = 'OPEN' AND due_at < $2`,
    [tenantId, before],
  );
}
