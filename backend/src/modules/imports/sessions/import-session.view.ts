import type { Actor } from '../../../common/rbac.js';
import { seesEveryContact } from '../../access/access.api.js';
import { maskPhone, PHONE_HIDDEN } from '../../leads/leads.api.js';
import { importMessage } from '../parsing/import-messages.constants.js';
import type { Import, ImportError } from '../shared/import.entities.js';
import { AGENTS_SHEET } from '../templates/agent-sheet.data.js';

/** IMP-12: one import as the history lists it. */
export function toSummary(item: Import, userNames: Map<string, string>) {
  return {
    id: item.id,
    kind: item.kind,
    scope: item.scope,
    fileName: item.fileName,
    source: item.source,
    snapshotDate: item.snapshotDate,
    status: item.status,
    sheets: item.sheets,
    userId: item.userId,
    userName: userNames.get(item.userId) ?? null,
    createdAt: item.createdAt,
    committedAt: item.committedAt,
    progress: item.progress,
    // Decided 11/12/2026: the review and the deletion, with the note the uploader follows
    submittedAt: item.submittedAt,
    reviewedBy: item.reviewedBy,
    reviewerName: item.reviewedBy
      ? (userNames.get(item.reviewedBy) ?? null)
      : null,
    reviewedAt: item.reviewedAt,
    reviewNote: item.reviewNote,
    revertedAt: item.revertedAt,
    reverterName: item.revertedBy
      ? (userNames.get(item.revertedBy) ?? null)
      : null,
    revertNote: item.revertNote,
  };
}

type QuotedProblem = Pick<
  ImportError,
  'sheet' | 'code' | 'recordKey' | 'messageVi'
>;

/**
 * CLAUDE.md rule 3 (changed 03/12/2026): a lead file's rows are keyed by the customer's phone, and
 * an error can quote a phone it refused. Only the uploader, who holds the file anyway, and the GA
 * director, who sees every customer's contact data (09/12/2026), see them; anyone else reading the
 * import (Admin with `imports.view_all`) gets them masked.
 */
export function problemView(actor: Actor, found: Import) {
  const sees = found.userId === actor.id || seesEveryContact(actor);
  // The messages that quote a customer's phone: a lead's, or the customer of an activity (an
  // agent's own phone on 01_Agents is not one)
  const quotesPhone = (item: QuotedProblem) =>
    found.kind === 'LEADS'
      ? item.code === 'invalid_phone' || item.code === 'padded_key'
      : item.code === 'invalid_phone' && item.sheet !== AGENTS_SHEET.name;
  return (item: QuotedProblem) => {
    if (sees) return { recordKey: item.recordKey, messageVi: item.messageVi };
    return {
      recordKey:
        found.kind === 'LEADS' && item.recordKey
          ? maskPhone(item.recordKey)
          : item.recordKey,
      messageVi: quotesPhone(item)
        ? importMessage(item.code, { v: PHONE_HIDDEN })
        : item.messageVi,
    };
  };
}
