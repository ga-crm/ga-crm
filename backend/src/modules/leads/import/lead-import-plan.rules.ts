import { normalizeName } from '../../../common/normalize.js';
import { UNDETERMINED_SOURCE } from '../options/lead-options.constants.js';
import { stageFor } from '../shared/lead.rules.js';
import { classificationChange, copied } from './lead-import-values.rules.js';
import type {
  ExistingLead,
  KnownAgent,
  LeadPlan,
  LeadWrite,
  ParsedLeadRow,
  PlanIssue,
} from './lead-import-plan.types.js';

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

/** What planLeads builds up while it walks the rows. */
interface PlanState {
  issues: PlanIssue[];
  writes: LeadWrite[];
  counts: LeadPlan['counts'];
  seen: Set<string>;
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
  /** An agent name nobody has refuses the row instead of leaving the lead unassigned. */
  knownAgentsOnly = false,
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
    // Decided 13/12/2026 (owner): each agent manages only their own data, so an agent's file never
    // writes over a lead another agent looks after; the row is refused and the lead stays as it is
    if (
      uploaderCode &&
      current?.assignedAgentCode &&
      current.assignedAgentCode !== uploaderCode
    ) {
      reject(state, rowNo, key, 'lead_of_other_agent', 'Số điện thoại');
      continue;
    }
    const assignee = uploaderCode
      ? uploaderAssignee(current, uploaderCode)
      : resolveAssignee(
          state,
          rowNo,
          key,
          data,
          agents,
          agentMapping,
          knownAgentsOnly,
        );
    if (!assignee.ok) continue;
    const { assignTo } = assignee;

    if (current && uploaderCode && assignTo && !isNewer(data, current)) {
      planClaim(state, rowNo, key, data, current, assignTo);
      continue;
    }
    if (current) {
      planUpdate(state, rowNo, key, data, current, assignTo, lockedLeadIds);
      continue;
    }
    planInsert(state, rowNo, key, data, assignTo);
  }

  return {
    writes: state.writes,
    issues: state.issues,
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
 * becomes the uploader's too; another agent's lead is refused before this (decided 13/12/2026).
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
 * but an unknown code is a mistake in the file and refuses the row; in a Google Sheet, read with
 * nobody watching, so is a name (decided 24/12/2026, owner).
 */
function resolveAssignee(
  state: PlanState,
  rowNo: number,
  key: string,
  data: ParsedLeadRow,
  agents: readonly KnownAgent[],
  agentMapping: Readonly<Record<string, string | null>>,
  knownAgentsOnly: boolean,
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
      else if (knownAgentsOnly || /^\d+$/.test(data.agentValue)) {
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
  if (!isNewer(data, current)) {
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
      ...(data.description && { description: data.description }),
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
      data.description && data.description !== current.description
        ? data.description
        : undefined,
    history,
  });
}

/** IMP-26: same day means the CRM wins, since the file has no time of day. */
function isNewer(data: ParsedLeadRow, current: ExistingLead): boolean {
  return !!data.rowDate && rowInstant(data.rowDate) > current.updatedAt;
}

/**
 * Decided 10/12/2026 (owner): an agent who uploads a lead nobody looks after receives it, even when
 * the row is not newer than the CRM. Only the assignment changes; the lead's data stays (IMP-26).
 */
function planClaim(
  state: PlanState,
  rowNo: number,
  key: string,
  data: ParsedLeadRow,
  current: ExistingLead,
  assignTo: string,
) {
  state.issues.push({
    row: rowNo,
    key,
    code: 'lead_claimed',
    severity: 'warning',
  });
  state.counts.warnings++;
  state.counts.updated++;
  state.writes.push({
    rowNo,
    leadId: current.id,
    values: { phone: key, fullName: data.fullName, stage: current.stage },
    assignTo,
    // LEAD-22, as a moved lead: a contact task unless the lead already has a care status
    createTask: !current.careStatus,
    history: [],
    assignOnly: true,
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
  state.writes.push({
    rowNo,
    values: {
      phone: key,
      fullName: data.fullName,
      // Decided 25/11/2026: only the name and phone are required in a GA's file
      source: data.source ?? UNDETERMINED_SOURCE,
      ...copied(data),
      // Decided 20/12/2026 (owner): a row with no interest gives "Chưa xác định", and the lead
      // stays "Mới" as the stage only follows what the file says
      interest: data.interest ?? 'UNDETERMINED',
      ...(data.careStatus && { careStatus: data.careStatus }),
      ...(data.description && { description: data.description }),
      consentMarketing: !!data.consent,
      stage: stageFor(data.careStatus, data.interest, 'NEW'),
    },
    campaignName: data.campaignName,
    rowDate: data.rowDate,
    assignTo,
    createTask: !!assignTo && !data.careStatus,
    note: data.description,
    history: [],
  });
}
