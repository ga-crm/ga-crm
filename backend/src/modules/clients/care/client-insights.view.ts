import type { Comment, Interaction } from '../../leads/leads.api.js';
import { HIDDEN_FIELDS } from '../shared/client.constants.js';
import type { RecordChange } from '../shared/client.entities.js';

/** NOTE-1: notes and contacts in one timeline, newest first */
export const noteViews = (notes: readonly Interaction[]) =>
  notes.map((note) => ({
    id: note.id,
    type: note.type,
    note: note.note,
    outcome: note.outcome,
    occurredAt: note.occurredAt,
    createdBy: note.createdBy,
  }));

/** CMT-5: the comments on the client. */
export const commentViews = (comments: readonly Comment[]) =>
  comments.map((item) => ({
    id: item.id,
    body: item.body,
    authorUserId: item.authorUserId,
    mentions: item.mentions ?? [],
    createdAt: item.createdAt,
  }));

/** CUS-15 "Lịch sử", each change with the name of the file it came from. */
/** A private field's value in the history: that it was set, never what it was. */
const hiddenValue = (field: string, value: string | null) =>
  value && HIDDEN_FIELDS.has(field) && value !== '***' && !/^\*+$/.test(value)
    ? '***'
    : value;

export const historyViews = (
  history: readonly RecordChange[],
  fileOf: ReadonlyMap<string, string>,
) =>
  history.map((item) => ({
    id: item.id,
    entity: item.entity,
    entityKey: item.entityKey,
    field: item.field,
    // PDP-9: rows written before a field became private (the care note, 06/12/2026) never show it
    oldValue: hiddenValue(item.field, item.oldValue),
    newValue: hiddenValue(item.field, item.newValue),
    importId: item.importId,
    fileName: item.importId ? (fileOf.get(item.importId) ?? null) : null,
    changedBy: item.changedBy,
    changedAt: item.changedAt,
  }));
