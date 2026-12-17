import type { Interaction } from '../shared/lead.entities.js';

/**
 * Decided 17/12/2026 (owner): one entry of a lead's care log as the lead page shows it: what was
 * done, its result, the day promised for the next contact, how late it came, and when it was written.
 */
export function careEntryView<Image>(item: Interaction & { images: Image[] }) {
  return {
    id: item.id,
    type: item.type,
    note: item.note,
    outcome: item.outcome,
    result: item.result,
    nextOn: item.nextOn,
    lateDays: item.lateDays,
    occurredAt: item.occurredAt,
    createdAt: item.createdAt,
    source: item.source,
    initial: item.initial,
    createdBy: item.createdBy,
    editedAt: item.editedAt,
    images: item.images,
  };
}
