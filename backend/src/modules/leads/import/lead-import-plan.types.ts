import type {
  LeadCareStatus,
  LeadInterest,
  LeadStage,
} from '../shared/lead.rules.js';

/** The shapes planLeads reads and returns (section 12.4). */

/**
 * One finding on a file row. The same shape as the imports module's `PlanIssue`, which reports it;
 * declared here so the plan of a lead file does not depend on that module.
 */
export interface PlanIssue {
  row: number;
  column?: string;
  code: string;
  key: string;
  severity: 'error' | 'warning' | 'skipped';
}

/** One file row after its cells were checked (section 19.7). Blank cells are simply absent. */
export interface ParsedLeadRow {
  phone: string;
  fullName: string;
  source?: string;
  rowDate?: string;
  agentValue?: string;
  externalId?: string;
  phoneSource?: string;
  interest?: LeadInterest;
  careStatus?: LeadCareStatus;
  campaignName?: string;
  progressNote?: string;
  lostReason?: string;
  messageStatus?: string;
  followUp10d?: string;
  followUp15d?: string;
  followUp20d?: string;
  handlingNote?: string;
  cdytStats?: string;
  cdytProfile?: string;
  registeredAt?: string;
  gender?: string;
  email?: string;
  age?: number;
  province?: string;
  valueVnd?: number;
  extraInfo?: string;
  refLink?: string;
  productInterest?: string;
  productSecondary?: string;
  consent?: boolean;
}

export interface ExistingLead {
  id: string;
  phone: string;
  stage: LeadStage;
  interest?: LeadInterest;
  careStatus?: LeadCareStatus;
  assignedAgentCode?: string;
  progressNote?: string;
  consentMarketing: boolean;
  updatedAt: Date;
}

export interface LeadHistoryRow {
  field: string;
  oldValue?: string;
  newValue?: string;
}

export interface LeadWrite {
  rowNo: number;
  /** Absent for a new lead. */
  leadId?: string;
  values: Omit<
    ParsedLeadRow,
    'rowDate' | 'agentValue' | 'consent' | 'campaignName'
  > & {
    stage: LeadStage;
    consentMarketing?: boolean;
  };
  campaignName?: string;
  rowDate?: string;
  /** undefined means the assignment stays as it is. */
  assignTo?: string;
  /** LEAD-22: a row that already has a care status needs no contact task. */
  createTask: boolean;
  /**
   * Decided 10/12/2026: the row only hands an unassigned lead to its uploader; the lead's own data
   * stays as the CRM has it (IMP-26), so `values` is not written.
   */
  assignOnly?: boolean;
  previousAgent?: string;
  note?: string;
  history: LeadHistoryRow[];
}

export interface LeadPlan {
  writes: LeadWrite[];
  issues: PlanIssue[];
  campaignNames: string[];
  counts: {
    inserted: number;
    updated: number;
    rejected: number;
    skipped: number;
    warnings: number;
    managersCreated: number;
  };
}

export interface KnownAgent {
  agentCode: string;
  name: string;
}
