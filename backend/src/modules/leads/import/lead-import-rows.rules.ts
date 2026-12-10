import { normalizeName } from '../../../common/normalize.js';
import type { LeadTask } from '../activity/lead-task.types.js';
import type {
  Interaction,
  Lead,
  LeadHistory,
} from '../shared/lead.entities.js';
import { contactTaskTitle, today } from '../shared/lead.rules.js';
import type { LeadWrite } from './lead-import-plan.types.js';

/**
 * Steps of LeadImportService.applyImportPlan (section 12.4): the rows one write of a lead file
 * adds, once its lead id and the date of its row are known.
 */

/** What every write of one import shares. */
export interface ImportContext {
  tenantId: string;
  importId: string;
  userId: string;
  now: Date;
  /** LEAD-29: the contact deadline of the GA. */
  deadline: { hours: number; ms: number };
  stored: Map<string, Lead>;
  /** The commune another province dropped, by lead id. */
  droppedWard: Map<string, string | null>;
  campaignIds: Map<string, string>;
}

/** The rows one import writes, gathered over the plan's writes. */
export interface ImportRows {
  inserts: Record<string, unknown>[];
  updates: Record<string, unknown>[];
  historyRows: Partial<LeadHistory>[];
  notes: Partial<Interaction>[];
  taskRows: Partial<LeadTask>[];
  movedIds: string[];
  handedTo: Map<string, string[]>;
}

/** The lead row a write inserts or updates. */
export function addLeadRow(
  rows: ImportRows,
  write: LeadWrite,
  leadId: string,
  stamp: Date,
  { tenantId, importId, userId, now, campaignIds }: ImportContext,
): void {
  const campaignId = write.campaignName
    ? campaignIds.get(write.campaignName)
    : undefined;
  const consent = write.values.consentMarketing
    ? { consentAt: now, consentSource: 'IMPORT' }
    : {};
  const assignment = write.assignTo
    ? {
        assignedAgentCode: write.assignTo,
        assignedBy: userId,
        assignedAt: now,
        // Decided 27/11/2026, as assignMany: an assignee takes the lead out of the pool
        releasedAt: null,
        releasedFrom: null,
        releaseReason: null,
      }
    : {};
  // Decided 10/12/2026: a lead handed to its uploader by an older row keeps its own data
  if (write.leadId && write.assignOnly)
    rows.updates.push({
      id: leadId,
      ...assignment,
      assigneeSeenAt: null,
      assigneeViewedAt: null,
      updatedAt: stamp,
      lastImportId: importId,
    });
  else if (write.leadId)
    rows.updates.push({
      ...write.values,
      id: leadId,
      ...(write.values.fullName && {
        nameNorm: normalizeName(write.values.fullName),
      }),
      ...(campaignId && { campaignId }),
      ...consent,
      ...assignment,
      // NTF-2 + LEAD-25: a lead the file hands over is news to its new agent
      ...(write.assignTo && {
        assigneeSeenAt: null,
        assigneeViewedAt: null,
      }),
      updatedAt: stamp,
      lastImportId: importId,
    });
  else
    rows.inserts.push({
      ...write.values,
      id: leadId,
      tenantId,
      nameNorm: normalizeName(write.values.fullName),
      // LEAD-5
      leadDate: write.rowDate ?? today(now),
      origin: 'IMPORT',
      consentMarketing: !!write.values.consentMarketing,
      ...(campaignId && { campaignId }),
      ...consent,
      ...assignment,
      createdBy: userId,
      createdAt: now,
      updatedAt: stamp,
      lastImportId: importId,
    });
}

/** The history, note and contact task a write adds to its lead. */
export function addFollowUpRows(
  rows: ImportRows,
  write: LeadWrite,
  leadId: string,
  stamp: Date,
  context: ImportContext,
): void {
  const { tenantId, importId, userId, now, deadline } = context;
  // Decided 26/11/2026: the commune another province dropped
  if (context.droppedWard.has(leadId))
    rows.historyRows.push({
      field: 'ward',
      oldValue: context.droppedWard.get(leadId) ?? null,
      newValue: null,
      tenantId,
      leadId,
      importId,
      changedBy: userId,
      changedAt: stamp,
    });
  // IMP-29: history carries the date of the file row
  for (const row of write.history)
    rows.historyRows.push({
      field: row.field,
      oldValue: row.oldValue ?? null,
      newValue: row.newValue ?? null,
      tenantId,
      leadId,
      importId,
      changedBy: userId,
      changedAt: stamp,
    });
  if (write.assignTo) {
    rows.historyRows.push({
      tenantId,
      leadId,
      field: 'assignee',
      oldValue: write.previousAgent ?? null,
      newValue: write.assignTo,
      importId,
      changedBy: userId,
      changedAt: stamp,
    });
    if (write.leadId) rows.movedIds.push(leadId);
  }
  // NOTE-7: the note belongs to whoever looks after the lead now, moved by the file or not
  if (write.note)
    rows.notes.push({
      tenantId,
      leadId,
      agentCode:
        write.assignTo ??
        (write.leadId
          ? context.stored.get(write.leadId)?.assignedAgentCode
          : null) ??
        null,
      type: 'NOTE',
      note: write.note,
      occurredAt: stamp,
      source: 'IMPORT',
      initial: !write.leadId,
      createdBy: userId,
      createdAt: now,
    });
  if (write.createTask)
    rows.taskRows.push({
      tenantId,
      leadId,
      agentCode: write.assignTo ?? null,
      title: contactTaskTitle(deadline.hours),
      dueAt: new Date(now.getTime() + deadline.ms),
      status: 'OPEN',
      source: 'AUTO_ASSIGN',
      createdBy: userId,
      createdAt: now,
    });
}
