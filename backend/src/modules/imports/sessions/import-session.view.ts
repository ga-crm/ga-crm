import { Role } from '../../../common/rbac.js';
import type { Actor } from '../../../common/rbac.js';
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
    snapshotDate: item.snapshotDate,
    status: item.status,
    sheets: item.sheets,
    userId: item.userId,
    userName: userNames.get(item.userId) ?? null,
    createdAt: item.createdAt,
    committedAt: item.committedAt,
    progress: item.progress,
  };
}

/**
 * CLAUDE.md rule 3 (decided 27/11/2026): a lead file's rows are keyed by the customer's phone, and
 * an error can quote a phone it refused. Whoever reads another person's import with
 * `imports.view_all` (Admin) gets them masked; the uploader and the GA director see them.
 */
export function problemView(actor: Actor, found: Import) {
  const sees = found.userId === actor.id || actor.roles.includes(Role.GAD);
  // The messages that quote a customer's phone: a lead's, or the customer of an activity (an
  // agent's own phone on 01_Agents is not one)
  const quotesPhone = (item: ImportError) =>
    found.kind === 'LEADS'
      ? item.code === 'invalid_phone' || item.code === 'padded_key'
      : item.code === 'invalid_phone' && item.sheet !== AGENTS_SHEET.name;
  return (item: ImportError) => {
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
