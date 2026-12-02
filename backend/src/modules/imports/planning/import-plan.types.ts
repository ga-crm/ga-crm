import type { AgentPlan } from '../../agents/agents.api.js';
import type {
  ActivityPlan,
  SheetResult,
  SuccessPlan,
} from '../../clients/clients.api.js';
import type { LeadPlan } from '../../leads/leads.api.js';

/** What one import would do, sheet by sheet. */
export interface Planned {
  results: Map<string, SheetResult>;
  agents?: AgentPlan;
  lead?: LeadPlan;
  success?: SuccessPlan;
  activities?: ActivityPlan;
}

/** The staged rows of one sheet, as the plans read them. */
export type StagedRows = { rowNo: number; data: unknown }[];
