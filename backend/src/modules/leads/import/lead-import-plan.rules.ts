import { normalizeName } from '../../../common/normalize.js';
import {
  type LeadCareStatus,
  type LeadInterest,
  type LeadStage,
  stageFor,
} from '../shared/lead.rules.js';
import { classificationChange, copied } from './lead-import-values.rules.js';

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

const NOT_A_PERSON_WORD = /^(FC|TVV|TU VAN VIEN|TU VAN)\s+/;

/**
 * IMP-24: by code, by full name, or by the short name people write in these files ("Minh", "FC Trang").
 * A value that fits more than one agent is left for the person to choose.
 */
export function matchAgent(
  value: string,
  agents: readonly KnownAgent[],
): KnownAgent | null {
  const raw = value.trim();
  const byCode = agents.find((agent) => agent.agentCode === raw);
  if (byCode) return byCode;

  const byName = (name: string) =>
    agents.filter((agent) => normalizeName(agent.name) === name);
  const whole = byName(normalizeName(raw));
  if (whole.length > 0) return whole.length === 1 ? whole[0] : null;

  const wanted = normalizeName(raw).replace(NOT_A_PERSON_WORD, '');
  if (!wanted) return null;
  const exact = byName(wanted);
  if (exact.length === 1) return exact[0];
  if (exact.length > 1) return null;
  const partial = agents.filter((agent) =>
    normalizeName(agent.name).split(' ').includes(wanted),
  );
  return partial.length === 1 ? partial[0] : null;
}

/** IMP-26: a date-only file row counts as midnight in Vietnam. */
export const rowInstant = (date: string): Date =>
  new Date(`${date}T00:00:00+07:00`);

/** The source a new lead gets when its file row leaves "Nguồn" blank (decided 25/11/2026). */
export const UNKNOWN_SOURCE = 'Chưa rõ nguồn';

/** What planLeads builds up while it walks the rows. */
interface PlanState {
  issues: PlanIssue[];
  writes: LeadWrite[];
  counts: LeadPlan['counts'];
  seen: Set<string>;
  campaignNames: Set<string>;
  codes: Set<string>;
}

/**
 * Section 12.4 as a pure function: what these rows would do to these leads. Validation runs it for the
 * preview, and commit runs it again on fresh data inside the transaction.
 */
export function planLeads(
  rows: readonly { rowNo: number; data: ParsedLeadRow }[],
  existing: ReadonlyMap<string, ExistingLead>,
  agents: readonly KnownAgent[],
  agentMapping: Readonly<Record<string, string | null>>,
  lockedLeadIds: ReadonlySet<string>,
  uploaderCode?: string,
): LeadPlan {
  const state: PlanState = {
    issues: [],
    writes: [],
    counts: {
      inserted: 0,
      updated: 0,
      rejected: 0,
      skipped: 0,
      warnings: 0,
      managersCreated: 0,
    },
    seen: new Set<string>(),
    campaignNames: new Set<string>(),
    codes: new Set(agents.map((agent) => agent.agentCode)),
  };

  for (const { rowNo, data } of [...rows].sort((a, b) => a.rowNo - b.rowNo)) {
    const key = data.phone;
    // IMP-9
    if (state.seen.has(key)) {
      reject(state, rowNo, key, 'duplicate_key');
      continue;
    }
    state.seen.add(key);

    const current = existing.get(key);
    const assignee = uploaderCode
      ? uploaderAssignee(current, uploaderCode)
      : resolveAssignee(state, rowNo, key, data, agents, agentMapping);
    if (!assignee.ok) continue;
    const { assignTo } = assignee;

    if (current) {
      planUpdate(state, rowNo, key, data, current, assignTo, lockedLeadIds);
      continue;
    }
    planInsert(state, rowNo, key, data, assignTo);
  }

  return {
    writes: state.writes,
    issues: state.issues,
    campaignNames: [...state.campaignNames],
    counts: state.counts,
  };
}

function reject(
  state: PlanState,
  row: number,
  key: string,
  code: string,
  column?: string,
) {
  state.issues.push({ row, key, code, column, severity: 'error' });
  state.counts.rejected++;
}

/**
 * Decided 10/12/2026 (owner): the leads an agent uploads are that agent's, whatever the file's
 * agent column says, and a lead manager reassigns them afterwards. A lead nobody looks after
 * becomes the uploader's too; another agent's lead keeps its agent.
 */
function uploaderAssignee(
  current: ExistingLead | undefined,
  uploaderCode: string,
): { ok: true; assignTo: string | undefined } {
  return {
    ok: true,
    assignTo: current?.assignedAgentCode ? undefined : uploaderCode,
  };
}

/**
 * IMP-24: the person's choice first, then a match. An unknown name leaves the lead unassigned,
 * but an unknown code is a mistake in the file and refuses the row.
 */
function resolveAssignee(
  state: PlanState,
  rowNo: number,
  key: string,
  data: ParsedLeadRow,
  agents: readonly KnownAgent[],
  agentMapping: Readonly<Record<string, string | null>>,
): { ok: true; assignTo: string | undefined } | { ok: false } {
  let assignTo: string | undefined;
  if (data.agentValue) {
    const mapped = agentMapping[data.agentValue];
    if (mapped !== undefined) {
      if (mapped !== null && !state.codes.has(mapped)) {
        reject(state, rowNo, key, 'agent_not_found', 'Mã đại lý');
        return { ok: false };
      }
      assignTo = mapped ?? undefined;
    } else {
      const match = matchAgent(data.agentValue, agents);
      if (match) assignTo = match.agentCode;
      else if (/^\d+$/.test(data.agentValue)) {
        reject(state, rowNo, key, 'agent_not_found', 'Mã đại lý');
        return { ok: false };
      }
    }
  }
  return { ok: true, assignTo };
}

/** A row for a lead the CRM already has: skipped, refused, or an update with its history. */
function planUpdate(
  state: PlanState,
  rowNo: number,
  key: string,
  data: ParsedLeadRow,
  current: ExistingLead,
  assignTo: string | undefined,
  lockedLeadIds: ReadonlySet<string>,
) {
  // IMP-26: same day means the CRM wins, since the file has no time of day
  if (!data.rowDate || rowInstant(data.rowDate) <= current.updatedAt) {
    state.issues.push({
      row: rowNo,
      key,
      code: 'lead_not_newer',
      severity: 'skipped',
    });
    state.counts.skipped++;
    return;
  }
  // LEAD-9
  const moving =
    assignTo !== undefined && assignTo !== current.assignedAgentCode;
  if (moving && lockedLeadIds.has(current.id)) {
    reject(state, rowNo, key, 'own_lead_locked', 'Mã đại lý');
    return;
  }

  state.issues.push({
    row: rowNo,
    key,
    code: 'lead_exists',
    severity: 'warning',
  });
  state.counts.warnings++;
  state.counts.updated++;

  const { history, careStatus, stage } = classificationChange(data, current);
  if (data.campaignName) state.campaignNames.add(data.campaignName);

  state.writes.push({
    rowNo,
    leadId: current.id,
    values: {
      phone: key,
      fullName: data.fullName,
      // A blank source keeps the lead's own
      ...(data.source && { source: data.source }),
      ...copied(data),
      ...(data.interest && { interest: data.interest }),
      ...(data.careStatus && { careStatus: data.careStatus }),
      ...(data.progressNote && { progressNote: data.progressNote }),
      // IMP-27: a file can give consent but never take it away
      ...(data.consent &&
        !current.consentMarketing && { consentMarketing: true }),
      stage,
    },
    campaignName: data.campaignName,
    rowDate: data.rowDate,
    ...(moving && { assignTo, previousAgent: current.assignedAgentCode }),
    createTask: moving && !careStatus,
    // NOTE-7: only when the text changed
    note:
      data.progressNote && data.progressNote !== current.progressNote
        ? data.progressNote
        : undefined,
    history,
  });
}

/** A row for a phone the CRM does not have yet: a new lead. */
function planInsert(
  state: PlanState,
  rowNo: number,
  key: string,
  data: ParsedLeadRow,
  assignTo: string | undefined,
) {
  state.counts.inserted++;
  if (data.campaignName) state.campaignNames.add(data.campaignName);
  state.writes.push({
    rowNo,
    values: {
      phone: key,
      fullName: data.fullName,
      // Decided 25/11/2026: only the name and phone are required in a GA's file
      source: data.source ?? UNKNOWN_SOURCE,
      ...copied(data),
      ...(data.interest && { interest: data.interest }),
      ...(data.careStatus && { careStatus: data.careStatus }),
      ...(data.progressNote && { progressNote: data.progressNote }),
      consentMarketing: !!data.consent,
      stage: stageFor(data.careStatus, data.interest, 'NEW'),
    },
    campaignName: data.campaignName,
    rowDate: data.rowDate,
    assignTo,
    createTask: !!assignTo && !data.careStatus,
    note: data.progressNote,
    history: [],
  });
}
