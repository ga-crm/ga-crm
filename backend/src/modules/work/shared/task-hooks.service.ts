import { Injectable } from '@nestjs/common';
import type { OnModuleInit } from '@nestjs/common';
import { TaskStoreService } from '../../leads/leads.api.js';
import {
  cancelAutoAssignTask,
  cancelAutoAssignTasks,
  cancelNextActionTasks,
  cancelOpenTasks,
  completeAutoAssignTasks,
  handOverOpenTasks,
  eraseTaskTitles,
  findLeadTask,
  insertTaskRows,
  insertTasks,
  moveTasks,
  releaseClientTasks,
  reopenSuspendedTasks,
  saveTask,
  suspendLeadTasks,
  taskCounts,
  tasksOfLead,
  updateTask,
} from './task-store.queries.js';

/**
 * leads writes the tasks of its leads, and `tasks` belongs to this module, which calls leads. So
 * leads declares what it needs (TaskStore) and this registers it at start-up
 * (docs/kien-truc-backend.md, section 6.2).
 */
@Injectable()
export class TaskHooksService implements OnModuleInit {
  constructor(private readonly store: TaskStoreService) {}

  onModuleInit(): void {
    this.store.register({
      cancelAutoAssignTasks,
      cancelOpenTasks,
      handOverOpenTasks,
      insertTasks,
      insertTaskRows,
      cancelNextActionTasks,
      completeAutoAssignTasks,
      tasksOfLead,
      saveTask,
      findLeadTask,
      updateTask,
      suspendLeadTasks,
      reopenSuspendedTasks,
      eraseTaskTitles,
      cancelAutoAssignTask,
      moveTasks,
      taskCounts,
      releaseClientTasks,
    });
  }
}
