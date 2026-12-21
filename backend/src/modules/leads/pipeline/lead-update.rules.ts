import { ErrorCode } from '../../../common/errors.js';
import type { Actor } from '../../../common/rbac.js';
import type {
  Lead,
  LeadHistory,
  LeadReleaseReason,
} from '../shared/lead.entities.js';
import {
  isSystemCare,
  type LeadCareStatus,
  type LeadInterest,
  type LeadStage,
  needsContactFirst,
  stageFor,
} from '../shared/lead.rules.js';

/** Steps of LeadUpdateService.update (section 17.7 PATCH) that need no database. */

type HistoryValue = string | number | boolean | Date | null | undefined;

/** History values are text (LEAD-20). */
const text = (value: HistoryValue): string | null =>
  value === undefined || value === null
    ? null
    : value instanceof Date
      ? value.toISOString()
      : String(value);

/** One PATCH on one lead: the fields it sets on the lead and the history rows it writes. */
export interface LeadEdit {
  lead: Lead;
  now: Date;
  rows: Partial<LeadHistory>[];
  dirty: Set<keyof Lead>;
  /** Sets a field without a history row. */
  set: <K extends keyof Lead>(field: K, value: Lead[K]) => void;
  /** Adds a history row. */
  log: (field: string, oldValue: HistoryValue, newValue: HistoryValue) => void;
  /** Sets a field and logs it, when the value differs; '' and undefined mean null. */
  change: <K extends keyof Lead>(
    field: K,
    value: Lead[K] | undefined,
    historyField?: string,
  ) => void;
}

/** Starts the edit of a lead by a person at `now`. */
export function editLead(
  lead: Lead,
  tenantId: string,
  userId: string,
  now: Date,
): LeadEdit {
  const rows: Partial<LeadHistory>[] = [];
  const dirty = new Set<keyof Lead>();
  const set = <K extends keyof Lead>(field: K, value: Lead[K]) => {
    lead[field] = value;
    dirty.add(field);
  };
  const log = (
    field: string,
    oldValue: HistoryValue,
    newValue: HistoryValue,
  ) => {
    rows.push({
      tenantId,
      leadId: lead.id,
      field,
      oldValue: text(oldValue),
      newValue: text(newValue),
      changedBy: userId,
      changedAt: now,
    });
  };
  const change = <K extends keyof Lead>(
    field: K,
    value: Lead[K] | undefined,
    historyField: string = field,
  ) => {
    const next = (
      value === '' || value === undefined ? null : value
    ) as Lead[K];
    if (next === lead[field]) return;
    log(historyField, lead[field] as HistoryValue, next as HistoryValue);
    set(field, next);
  };
  return { lead, now, rows, dirty, set, log, change };
}

/** The interest and care status a lead had before the PATCH classified it. */
export interface Classification {
  interestBefore: LeadInterest | null;
  careBefore: LeadCareStatus | null;
}

/**
 * The stage a PATCH leaves: an explicit target (LEAD-19), else the one the classification drives.
 * OPT-7: moving to a care status the GA added is a label change, not a stage change.
 */
export function stageAfter(
  lead: Lead,
  target: LeadStage | undefined,
  { interestBefore, careBefore }: Classification,
): LeadStage {
  const drivesStage =
    lead.interest !== interestBefore ||
    (lead.careStatus !== careBefore && isSystemCare(lead.careStatus));
  return target !== undefined && target !== 'LOST' && target !== 'SUBMITTED'
    ? target
    : drivesStage
      ? stageFor(lead.careStatus, lead.interest, lead.stage)
      : lead.stage;
}

/**
 * Decided 20/12/2026 (owner): past "Mới" only with a contact logged; a care entry logs it first. A
 * stage picked by hand is refused (null). The interest or care result that would take a new lead to
 * "Đã liên hệ" leaves it at "Mới" until a contact is logged; a won lead still moves on (it is flagged
 * until a contact is logged).
 */
export function loggedStage(
  lead: Pick<Lead, 'stage' | 'lastContactAt'>,
  stage: LeadStage,
  target: LeadStage | undefined,
): LeadStage | null {
  if (!needsContactFirst(lead, lead.stage, stage)) return stage;
  if (target !== undefined) return null;
  return lead.stage === 'NEW' && stage === 'CONTACTED' ? 'NEW' : stage;
}

/** The changes that show someone is caring for a lead (decided 17/12/2026). */
const CARE_FIELDS = new Set(['careStatus', 'interest', 'stage', 'nextAction']);

/**
 * Decided 17/12/2026 (owner): the assignee updating the care result, interest, stage or next
 * appointment is caring for the lead, so the daily round counts its days from then (`caredAt`).
 * Someone else's edit, and a contact logged as an activity, do not count here.
 */
export function caresFor(
  actor: Pick<Actor, 'agentCode'>,
  lead: Pick<Lead, 'assignedAgentCode'>,
  rows: Partial<LeadHistory>[],
): boolean {
  return (
    !!actor.agentCode &&
    actor.agentCode === lead.assignedAgentCode &&
    rows.some((row) => CARE_FIELDS.has(row.field ?? ''))
  );
}

/** Decided 20/12/2026 (owner): a reason belongs to a lead left "Chốt xịt", and nothing else. */
export const reasonFits = (
  reason: string | null | undefined,
  care: LeadCareStatus | null,
): boolean => reason === undefined || reason === null || care === 'DROPPED';

/**
 * Decided 27/11/2026, narrowed 20/12/2026 (owner): only a lead marked "Chốt xịt" goes back to the
 * pool. "Không quan tâm", as an interest or a care result, leaves it with its agent, who manages
 * their own leads.
 */
export function releaseReasonOf(
  lead: Lead,
  { careBefore }: Classification,
): LeadReleaseReason | null {
  return lead.careStatus !== careBefore && lead.careStatus === 'DROPPED'
    ? 'DROPPED'
    : null;
}

/**
 * The numbers a lead still lacks, as an error code, or null. LEAD-19 (decided 21/12/2026, owner): a
 * move to SUBMITTED picked by hand needs the application number itself, not only a policy number; one
 * stored already counts. LEAD-11: a won lead needs an application or a policy number.
 */
export function numbersMissing(
  target: LeadStage | undefined,
  lead: Pick<Lead, 'stage' | 'careStatus' | 'applicationNo' | 'policyNo'>,
): ErrorCode | null {
  if (
    target === 'SUBMITTED' &&
    lead.stage !== 'SUBMITTED' &&
    !lead.applicationNo
  )
    return ErrorCode.ApplicationRequired;
  if (lead.careStatus === 'WON' && !lead.applicationNo && !lead.policyNo)
    return ErrorCode.WonNeedsNumbers;
  return null;
}
