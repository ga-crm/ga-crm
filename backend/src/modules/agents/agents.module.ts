import { Module } from '@nestjs/common';
import { AgentEditingController } from './editing/agent-editing.controller.js';
import { AgentEditingService } from './editing/agent-editing.service.js';
import { UserAgentService } from './editing/user-agent.service.js';
import { AgentImportService } from './import/agent-import.service.js';
import { AgentRemovalStepsService } from './removal/agent-removal-steps.service.js';
import { AgentRemovalController } from './removal/agent-removal.controller.js';
import { AgentRemovalService } from './removal/agent-removal.service.js';
import { AgentAccountsService } from './shared/agent-accounts.service.js';
import { AgentTreeService } from './tree/agent-tree.service.js';
import { AgentsController } from './tree/agents.controller.js';
import { AgentsService } from './tree/agents.service.js';

/** Chapter 15 and section 17.6: the agent tree, edited by hand or from 01_Agents. */
@Module({
  controllers: [
    AgentsController,
    AgentEditingController,
    AgentRemovalController,
  ],
  providers: [
    AgentAccountsService,
    AgentTreeService,
    AgentsService,
    AgentEditingService,
    UserAgentService,
    AgentImportService,
    AgentRemovalStepsService,
    AgentRemovalService,
  ],
  exports: [
    AgentsService,
    AgentTreeService,
    UserAgentService,
    AgentImportService,
    AgentAccountsService,
    AgentRemovalStepsService,
  ],
})
export class AgentsModule {}
