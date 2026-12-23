import type { Reach } from '../../../common/rbac.js';
import type { ProductMatcher } from '../../products/products.api.js';
import type { LinkSource } from '../shared/client.constants.js';
import type {
  PolicyAgent,
  PolicyClient,
  PolicyProduct,
} from '../shared/client.entities.js';
import type { Handover, WantedHandover } from '../sheet-sync/handover.rules.js';
import type { SUCCESS_SHEETS } from './success-plan.rules.js';

/**
 * IMP-9: one problem the plan found in a row. The same shape as `PlanIssue` of the imports
 * module, declared here so the plan of the Success sheets does not import that module.
 */
export interface PlanIssue {
  row: number;
  column?: string;
  code: string;
  key: string;
  severity: 'error' | 'warning' | 'skipped';
  /** What the message quotes. */
  value?: string;
}

export type SheetName = (typeof SUCCESS_SHEETS)[keyof typeof SUCCESS_SHEETS];

/** Section 19.3. Only cells the file has appear (IMP-5). */
export interface ParsedClientRow {
  clientCode: string;
  name: string;
  tier?: string;
  activePolicies?: number;
  lapsedPolicies?: number;
  dob?: string;
  gender?: string;
  maritalStatus?: string;
  loyaltyPoints?: number;
  idUpdated?: boolean;
  ekycRegistered?: boolean;
  ekycRegisteredAt?: string;
  birthDayMonth?: string;
}

/** Section 19.4 */
export interface ParsedPolicyRow {
  policyNo: string;
  holderClientCode: string;
  insuredClientCode?: string;
  agentCode: string;
  holderName: string;
  insuredName?: string;
  status?: string;
  effectiveDate?: string;
  maturityDate?: string;
  splitPercent?: number;
  premiumFrequency?: string;
  premiumDueDate?: string;
  plannedPremiumVnd?: number;
  basePremiumVnd?: number;
  unpaidPremiumVnd?: number;
  aplDebtVnd?: number;
  hasBeneficiary?: boolean;
  contactAddress?: string;
  sumAssuredVnd?: number;
  graceEndDate?: string;
  assignmentType?: string;
  assignmentDate?: string;
  advancePremiumVnd?: number;
  totalPaidPremiumVnd?: number;
  basicPremiumVnd?: number;
  topUpPremiumVnd?: number;
}

/**
 * Section 19.5, and since 07/12/2026 the insurer's product file: a row names its product by code
 * (`productCode`, `productRole`) or by its place on the policy (`lineNo`, `productName`).
 */
export interface ParsedProductRow {
  policyNo: string;
  productCode?: string;
  productName?: string;
  productRole?: string;
  lineNo?: number;
  productType?: string;
  insuredName?: string;
  premiumVnd?: number;
  sumAssuredNote?: string;
  /** Decided 09/12/2026: "Mã sản phẩm gốc", the code this one stands for; for the reviewer only. */
  baseCode?: string;
  /** The policy as the product file repeats it: checked against the CRM, never written. */
  holderCode?: string;
  holderName?: string;
  mainInsuredName?: string;
  /** The holder's phone: fills a client who has none (CUS-3). */
  phone?: string;
  insuredCode?: string;
  sumAssuredVnd?: number;
  annualPremiumVnd?: number;
  plan?: string;
  startDate?: string;
  status?: string;
}

/** Section 19.5 */
export interface ParsedApplicationRow {
  applicationNo: string;
  policyNo?: string;
  agentCode: string;
  clientCode?: string;
  holderName: string;
  createdDate: string;
  receivedDate?: string;
  status: string;
  issuedDate?: string;
  productCode?: string;
  apeVnd?: number;
}

export type Row<T> = { rowNo: number; data: T };

/**
 * The planner works with the client codes of the file (DATA-1): they are what joins its sheets and
 * what finds a person again (`clients.success_code`). `imports/planning/success-planning.service.ts`
 * turns stored ids into codes before planning, and `success-import.service.ts` turns the codes back
 * into ids before writing (decided 25/11/2026).
 */
export type CodedPolicyClient = Omit<PolicyClient, 'clientId'> & {
  clientCode: string;
};
/** PRD-3: `insuredCode` "" = the main insured, or a person known only by name. */
export type CodedPolicyProduct = Omit<PolicyProduct, 'insuredClientId'> & {
  insuredCode: string;
};
export type Fields = Record<string, unknown>;

export interface ExistingClient extends Fields {
  clientCode: string;
  visibleAgentCodes: string[];
}

export interface ExistingPolicy extends Fields {
  policyNo: string;
  servicingAgentCode?: string;
  agents: PolicyAgent[];
  clients: CodedPolicyClient[];
  products: CodedPolicyProduct[];
  currentAgentCodes: string[];
}

export interface ExistingApplication extends Fields {
  applicationNo: string;
  agentCode: string;
}

/** Section 12.2: who may write what. GA_HEAD counts as tenant-wide. */
export interface SuccessUploader {
  tenantWide: boolean;
  reach: Reach;
  agentCode?: string;
  /** The uploader's own code and their downline (SCOPE-2). */
  scope: ReadonlySet<string>;
}

export interface SuccessPlanInput {
  clients: readonly Row<ParsedClientRow>[];
  policies: readonly Row<ParsedPolicyRow>[];
  products: readonly Row<ParsedProductRow>[];
  applications: readonly Row<ParsedApplicationRow>[];
  existingClients: ReadonlyMap<string, ExistingClient>;
  existingPolicies: ReadonlyMap<string, ExistingPolicy>;
  existingApplications: ReadonlyMap<string, ExistingApplication>;
  /** The catalogue's code of a product the file names, by type and name (TENANT-5). */
  productCodeOf?: ProductMatcher;
  /** Agents on the tree, plus those the file's 01_Agents adds. */
  knownAgents: ReadonlySet<string>;
  uploader: SuccessUploader;
  /**
   * Decided 03/12/2026: the agent whose contract list this is. Such a file holds only that agent's
   * share of a policy, so IMP-16 reads it as an agent's own file, whoever uploads it.
   */
  agentFile?: string;
  /**
   * Decided 24/12/2026 (owner): the GA's Google Sheet of clients. Each row belongs to the agent it
   * names; a client or policy another agent holds in the CRM waits for the GA director.
   */
  byRow?: boolean;
  /** The handovers of the sheet the GA director confirmed. */
  handovers?: readonly Handover[];
  now: Date;
}

/** IMP-21 */
export interface FieldChange {
  entity: 'client' | 'policy' | 'policy_product' | 'application';
  entityKey: string;
  field: string;
  oldValue?: string;
  newValue?: string;
}

export interface SheetCounts {
  inserted: number;
  updated: number;
  rejected: number;
  skipped: number;
  warnings: number;
  managersCreated: number;
}

export interface SheetResult {
  counts: SheetCounts;
  issues: PlanIssue[];
}

export interface PolicyState extends Fields {
  policyNo: string;
  servicingAgentCode?: string;
  agents: PolicyAgent[];
  currentAgentCodes: string[];
  clients: CodedPolicyClient[];
  products: CodedPolicyProduct[];
}

export interface SuccessPlan {
  sheets: Partial<Record<SheetName, SheetResult>>;
  clients: {
    clientCode: string;
    isNew: boolean;
    set: Fields;
    link?: { agentCode: string; source: LinkSource };
  }[];
  /** CUS-1: a policy holder or applicant the file names without a 02_Clients row. */
  implicitClients: { clientCode: string; name: string }[];
  policies: { isNew: boolean; state: PolicyState }[];
  applications: { applicationNo: string; isNew: boolean; set: Fields }[];
  changes: FieldChange[];
  /** Clients whose agent links must be worked out again after the write. */
  touchedClients: string[];
  /** Handovers of a Google Sheet still waiting for the GA director. */
  handovers: WantedHandover[];
  /** People of a policy handed over, and the agents who gave it up. */
  released: { clientCode: string; agentCodes: string[] }[];
  /**
   * Decided 25/11/2026: a client added by hand has no Success code. When the file names a new code
   * as the holder or main insured of a policy that person is on, the code becomes theirs, so the
   * file updates them instead of making a second client (MAN-8). Filled in by
   * `imports/planning/success-planning.service.ts`.
   */
  adoptions: { clientCode: string; clientId: string }[];
  /**
   * Decided 09/12/2026 (confirmed 10/12/2026): the product codes the accepted product rows use, as
   * the file names them. The commit compares them with the shared catalogue and queues the codes it
   * lacks for the GA director or Admin; a code never blocks the file.
   */
  productCodes: ProductCodeSeen[];
}

/** A product code a file names, and the policies of the file that use it. */
export interface ProductCodeSeen {
  productCode: string;
  productName?: string;
  productType?: string;
  productRole: string;
  baseCode?: string;
  policyNos: string[];
}
