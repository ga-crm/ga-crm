import { Injectable } from '@nestjs/common';
import type { OnModuleInit } from '@nestjs/common';
import { AgentRemovalStepsService } from '../../agents/agents.api.js';
import {
  cancelPendingToAgent,
  pendingToAgent,
} from './assignment-requests.queries.js';

/**
 * Decided 09/12/2026 (owner): a request to give leads or clients to an agent removed from the tree
 * can no longer be approved, so it is cancelled, by whoever removed the agent.
 */
@Injectable()
export class RemovedAgentRequestsService implements OnModuleInit {
  constructor(private readonly steps: AgentRemovalStepsService) {}

  onModuleInit(): void {
    this.steps.register({
      order: 40,
      count: async (db, scope, code) => ({
        requests: await pendingToAgent(db, scope.tenantId, code),
      }),
      move: async ({ scope, actor, code, now, db }) => ({
        requests: await cancelPendingToAgent(
          db,
          scope.tenantId,
          code,
          actor.id,
          now,
        ),
      }),
    });
  }
}
