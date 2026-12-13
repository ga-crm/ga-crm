import { Injectable } from '@nestjs/common';
import type { OnModuleInit } from '@nestjs/common';
import { AgentRemovalStepsService } from '../../agents/agents.api.js';
import { accountsUnderCode } from './user-lifecycle.queries.js';
import { UserLifecycleService } from './user-lifecycle.service.js';

/** Decided 09/12/2026 (owner): removing an agent from the tree disables their account. */
@Injectable()
export class RemovedAgentAccountsService implements OnModuleInit {
  constructor(
    private readonly steps: AgentRemovalStepsService,
    private readonly lifecycle: UserLifecycleService,
  ) {}

  onModuleInit(): void {
    this.steps.register({
      // Last: the other steps may notify people, and this one signs the agent out
      order: 90,
      removalOnly: true,
      count: async (db, scope, code) => ({
        accounts: (await accountsUnderCode(db, scope, code)).length,
      }),
      move: async ({ scope, actor, code, db }) => ({
        accounts: await this.lifecycle.disableUnderCode(scope, actor, code, db),
      }),
    });
  }
}
