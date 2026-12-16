import { Injectable } from '@nestjs/common';
import type { Scope } from '../../../common/rbac.js';
import { TenantDb } from '../../../core/tenancy/tenant-db.js';
import {
  DUE_LOOKBACK_MS,
  NotificationsService,
} from '../../notifications/notifications.api.js';
import { dayStart } from '../shared/work.rules.js';
import { openTasksBefore, tasksComingDue } from './reminder.queries.js';
import type { ReminderTask } from './reminder.queries.js';

/** TASK-7: where a task reminder leads. */
const taskLink = (task: ReminderTask): string =>
  task.leadId
    ? `/leads/${task.leadId}?tab=tasks`
    : task.clientId
      ? `/clients/${task.clientId}`
      : '/tasks';

/** TASK-7: the reminders about tasks, as steps of the reminder round (RemindersJob). */
@Injectable()
export class TaskRemindersService {
  constructor(
    private readonly tenantDb: TenantDb,
    private readonly notifications: NotificationsService,
  ) {}

  /** TASK-7: a task reaches its due time. */
  async dueTasks(scope: Scope, now: Date): Promise<void> {
    const due = await this.tenantDb.run(scope, (db) =>
      tasksComingDue(
        db,
        scope.tenantId,
        new Date(now.getTime() - DUE_LOOKBACK_MS),
        now,
      ),
    );
    if (due.length === 0) return;
    const keyOf = (task: ReminderTask) =>
      `task:${task.id}:${task.dueAt.getTime()}`;
    const fresh = await this.notifications.claim(scope, due.map(keyOf));
    const owners = await this.notifications.usersByAgent(
      scope,
      due.flatMap((task) => (task.agentCode ? [task.agentCode] : [])),
    );
    for (const task of due.filter((item) => fresh.has(keyOf(item)))) {
      // A personal task belongs to whoever wrote it (TASK-1)
      const user = task.agentCode ? owners.get(task.agentCode) : task.createdBy;
      if (!user) continue;
      await this.notifications.notify(scope, [user], {
        type: 'TASK_DUE',
        data: { taskId: task.id },
        link: taskLink(task),
      });
    }
  }

  /** TASK-7: what is still open from before today, one notice per person. */
  async overdueTasks(scope: Scope, today: string): Promise<void> {
    const late = await this.tenantDb.run(scope, (db) =>
      openTasksBefore(db, scope.tenantId, dayStart(today)),
    );
    if (late.length === 0) return;
    const owners = await this.notifications.usersByAgent(
      scope,
      late.flatMap((task) => (task.agentCode ? [task.agentCode] : [])),
    );
    const counts = new Map<string, number>();
    for (const task of late) {
      const user = task.agentCode ? owners.get(task.agentCode) : task.createdBy;
      if (user) counts.set(user, (counts.get(user) ?? 0) + 1);
    }
    for (const [user, count] of counts)
      await this.notifications.notify(scope, [user], {
        type: 'TASKS_OVERDUE',
        data: { count },
        // Decided 16/12/2026 (owner): the tasks it counts, due before today
        link: '/tasks?due=overdue',
      });
  }
}
