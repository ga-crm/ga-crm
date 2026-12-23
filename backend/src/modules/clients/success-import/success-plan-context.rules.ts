import { HIDDEN_FIELDS } from '../shared/client.constants.js';
import type {
  FieldChange,
  PolicyState,
  SheetResult,
  SuccessPlan,
  SuccessPlanInput,
  SuccessUploader,
} from './success-plan.types.js';

/** What `planSuccess` builds up while it walks sheets 03, 04, 05 and 02, in that order. */
export interface PlanContext {
  input: SuccessPlanInput;
  plan: SuccessPlan;
  /** Clients whose agent links must be worked out again (`plan.touchedClients`). */
  touched: Set<string>;
  /** The policies of the plan so far, as they will be written. */
  states: Map<string, PolicyState>;
  /** Policies 03_Policies names (not only reached from 04_Policy_Products). */
  fromFile: Set<string>;
  /** Clients the accepted rows name, with the agent of the row (`clientOf`), for the 02_Clients scope rule. */
  clientsOfMine: Set<string>;
  /** Phones of policy holders from the product file, by client code (07/12/2026). */
  holderPhones: Map<string, string>;
}

export const clientOf = (agentCode: string, clientCode: string) =>
  `${agentCode}:${clientCode}`;

export function newSheet(): SheetResult {
  return {
    counts: {
      inserted: 0,
      updated: 0,
      rejected: 0,
      skipped: 0,
      warnings: 0,
      managersCreated: 0,
    },
    issues: [],
  };
}

/**
 * Decided 13/12/2026 (owner): each agent manages only their own customers, and a line manager does
 * not own the customers of their line (CUS-7, 27/11/2026). So a staff file writes customer records
 * (applications, product lines) only under the uploader's own agent code, not their downline's.
 */
export const writesFor = (uploader: SuccessUploader, agentCode: string) =>
  uploader.tenantWide ||
  (!!uploader.agentCode && uploader.agentCode === agentCode);

/** A row's problems; an error rejects it, a warning only marks it. */
export const reporter = (sheet: SheetResult, rowNo: number, key: string) => {
  let rejected = false;
  let warned = false;
  return {
    error(code: string, column?: string) {
      sheet.issues.push({ row: rowNo, column, code, key, severity: 'error' });
      if (!rejected) sheet.counts.rejected++;
      rejected = true;
    },
    warn(code: string, column?: string) {
      sheet.issues.push({
        row: rowNo,
        column,
        code,
        key,
        severity: 'warning',
      });
      if (!warned) sheet.counts.warnings++;
      warned = true;
    },
    get rejected() {
      return rejected;
    },
  };
};

const asText = (value: unknown): string | undefined =>
  value === undefined || value === null
    ? undefined
    : value instanceof Date
      ? value.toISOString()
      : typeof value === 'object'
        ? JSON.stringify(value)
        : String(value as string | number | boolean);

/** IMP-21: one field that changes goes into the history; false when the value is the same. */
export const recordChange = (
  ctx: PlanContext,
  entity: FieldChange['entity'],
  entityKey: string,
  field: string,
  before: unknown,
  after: unknown,
): boolean => {
  const oldValue = asText(before);
  const newValue = asText(after);
  if (oldValue === newValue) return false;
  // Personal data: the history says it changed, without the value
  const hide = (value: string | undefined) =>
    value !== undefined && HIDDEN_FIELDS.has(field) ? '***' : value;
  ctx.plan.changes.push({
    entity,
    entityKey,
    field,
    oldValue: hide(oldValue),
    newValue: hide(newValue),
  });
  return true;
};
