import { Injectable } from '@nestjs/common';
import type { OnModuleInit } from '@nestjs/common';
import { AgentRemovalStepsService } from '../../agents/agents.api.js';
import { moveOpenTasks, openTaskCount } from './task.queries.js';

/**
 * Decided 09/12/2026 (owner): the open tasks of an agent removed from the tree go to the GA
 * director with their leads and clients, so no follow-up is dropped (TASK-1).
 */
@Injectable()
export class RemovedAgentTasksService implements OnModuleInit {
  constructor(private readonly steps: AgentRemovalStepsService) {}

  onModuleInit(): void {
    this.steps.register({
      order: 30,
      count: async (db, scope, code) => ({
        tasks: await openTaskCount(db, scope.tenantId, code),
      }),
      move: async ({ scope, code, directorCode, db }) => ({
        tasks: await moveOpenTasks(db, scope.tenantId, code, directorCode),
      }),
    });
  }
}
