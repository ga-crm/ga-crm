import { vietnamDay } from '../shared/report-period.rules.js';
import type {
  CommentDetail,
  CrmDetail,
  NoteDetail,
  SuccessDetail,
} from './activities.types.js';
import type { classifyActivities } from './activity-count.rules.js';

/** One classified activity behind a number of R2. */
type Entry = ReturnType<
  typeof classifyActivities<CrmDetail, SuccessDetail>
>[number];

/** Who is looking, as far as the list behind a number cares. */
export interface DetailViewer {
  /** The viewer's own agent code: their own notes are theirs to read. */
  agentCode?: string | null;
  /** CUS-16: someone with a client book sees Success content and client names. */
  detailed: boolean;
  /** Decided 29/11/2026: the director and Admin read every lead's notes. */
  readsLeadNotes: boolean;
  names: ReadonlyMap<string, string>;
}

/**
 * One row of the list behind a number of R2: whether it counts and why not, and only what the
 * viewer may see of the person and the text. Phones are never part of it.
 */
export function toDetailItem(entry: Entry, viewer: DetailViewer) {
  const { detailed, readsLeadNotes, names } = viewer;
  const base = {
    day: entry.day,
    type: entry.type,
    source: entry.source,
    agentCode: entry.item.agentCode,
    agentName: names.get(entry.item.agentCode) ?? null,
    counted: !entry.excluded,
    excluded: entry.excluded,
  };
  if (entry.source === 'CRM') {
    const item = entry.item;
    const onClient = !item.leadId && !!item.clientId;
    return {
      ...base,
      at: item.occurredAt,
      ref: item.id,
      status: null,
      leadId: item.leadId,
      clientId: detailed ? item.clientId : null,
      person: item.leadName ?? (detailed && onClient ? item.clientName : null),
      text: onClient
        ? detailed
          ? item.note
          : null
        : readsLeadNotes || item.agentCode === viewer.agentCode
          ? item.note
          : null,
      location: null,
    };
  }
  const item = entry.item;
  return {
    ...base,
    at: item.startedAt,
    // The activity's id on Success, to find it there
    ref: item.activityId,
    status: item.status,
    leadId: null,
    clientId: null,
    person: detailed ? item.customerName : null,
    text: detailed ? (item.title ?? item.note) : item.title,
    location: detailed ? item.location : null,
  };
}

/**
 * Decided 15/12/2026: a comment behind the "Góp ý" number. Whoever reads the report sees the leads of
 * the agents in it, so a lead's comment shows; a client's only to someone with a client book (CUS-16).
 */
export function toCommentItem(item: CommentDetail, viewer: DetailViewer) {
  const onClient = !item.leadId && !!item.clientId;
  return {
    day: vietnamDay(item.createdAt),
    type: 'COMMENT',
    source: 'CRM' as const,
    agentCode: item.agentCode,
    agentName: viewer.names.get(item.agentCode) ?? null,
    counted: true,
    excluded: null,
    at: item.createdAt,
    ref: item.id,
    status: null,
    leadId: item.leadId,
    clientId: viewer.detailed ? item.clientId : null,
    person: item.leadName ?? (viewer.detailed && onClient ? item.clientName : null),
    text: onClient && !viewer.detailed ? null : item.body,
    location: null,
  };
}

/**
 * Decided 16/12/2026: a note behind the "Tiến độ tư vấn" number. Its text follows the rules of a
 * contact's note: a lead's to the director, Admin and its author (29/11/2026), a client's to someone
 * with a client book (CUS-16).
 */
export function toNoteItem(item: NoteDetail, viewer: DetailViewer) {
  const onClient = !item.leadId && !!item.clientId;
  return {
    day: vietnamDay(item.occurredAt),
    type: 'NOTE',
    source: 'CRM' as const,
    agentCode: item.agentCode,
    agentName: viewer.names.get(item.agentCode) ?? null,
    counted: true,
    excluded: null,
    at: item.occurredAt,
    ref: item.id,
    status: null,
    leadId: item.leadId,
    clientId: viewer.detailed ? item.clientId : null,
    person: item.leadName ?? (viewer.detailed && onClient ? item.clientName : null),
    text: onClient
      ? viewer.detailed
        ? item.note
        : null
      : viewer.readsLeadNotes || item.agentCode === viewer.agentCode
        ? item.note
        : null,
    location: null,
  };
}

