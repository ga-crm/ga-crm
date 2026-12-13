/**
 * The face of the agents module (docs/kien-truc-backend.md, section 6.1): what other modules may
 * use. Import from here, never from a file inside the module.
 */
export { AgentsModule } from './agents.module.js';
export { AgentsService } from './tree/agents.service.js';
export { buildTree } from './tree/agent-tree.rules.js';
export { AgentTreeService } from './tree/agent-tree.service.js';
export { UserAgentService } from './editing/user-agent.service.js';
export { AgentImportService } from './import/agent-import.service.js';
export { planAgents } from './import/agent-import-plan.rules.js';
export type {
  AgentPlan,
  ExistingAgent,
  ParsedAgentRow,
  PlanIssue,
  UploaderScope,
} from './import/agent-import-plan.rules.js';
export type { Agent } from './shared/agent.entities.js';
export { AgentAccountsService } from './shared/agent-accounts.service.js';
export type { AgentAccounts } from './shared/agent-accounts.service.js';
export { AgentRemovalStepsService } from './removal/agent-removal-steps.service.js';
export type {
  AgentRemoval,
  AgentRemovalStep,
  HandOverReason,
} from './removal/agent-removal-steps.service.js';
export { agentNames } from './tree/agent-tree.queries.js';
export {
  AGENT_RANKS,
  AGENT_STATUSES,
  STOPPED_AGENT_STATUS,
} from './shared/agent.constants.js';
export type { AgentRank, AgentStatus } from './shared/agent.constants.js';
