import { Role } from '../../../common/rbac.js';
import type { Actor } from '../../../common/rbac.js';
import type { NotificationInput } from '../../notifications/notifications.api.js';
import type {
  AssignmentKind,
  AssignmentStatus,
  RequestRow,
} from './assignment-requests.types.js';
import { runsGa } from '../../access/access.api.js';

export const ASSIGNMENT_STATUSES: readonly AssignmentStatus[] = [
  'PENDING',
  'APPROVED',
  'REJECTED',
  'CANCELLED',
];

/** Kinds about one lead's supporters: the notices name that lead. */
export const SUPPORT_KINDS: readonly AssignmentKind[] = [
  'LEAVE_SUPPORT',
  'SUPPORT',
];

/**
 * Decided 27/11/2026: the GA director assigns customers outright; everyone else asks them. Decided
 * 04/12/2026: Admin assigns outright too, with no approval by the director.
 */
export const assignsOutright = (actor: Pick<Actor, 'roles'>): boolean =>
  runsGa(actor);

/** Decided 04/12/2026: the director and Admin decide every request (before, Admin only a supporter's). */
export const decides = (
  actor: Pick<Actor, 'roles'>,
  _kind: AssignmentKind,
): boolean => runsGa(actor);

/** Every request goes to both, either of whom answers it (decided 04/12/2026). */
export const decidersOf = (_kind: AssignmentKind): string[] => [
  Role.GAD,
  Role.Admin,
];

/** The status filter of the list, if it names one. */
export const statusOf = (status?: string): AssignmentStatus | undefined =>
  ASSIGNMENT_STATUSES.find((item) => item === status);

/** Decided 27/11/2026: tells the deciders a request waits for them. */
export function requestedNotice(
  requestId: string,
  kind: AssignmentKind,
  recordIds: readonly string[],
): NotificationInput {
  return {
    type: 'ASSIGN_REQUESTED',
    data: {
      requestId,
      count: recordIds.length,
      kind,
      // The notice names the lead someone wants to stop supporting
      ...(SUPPORT_KINDS.includes(kind) && { leadId: recordIds[0] }),
    },
    link: '/assignment-requests',
  };
}

/** Tells the requester how their request was answered. */
export function decidedNotice(
  row: Pick<RequestRow, 'id' | 'kind' | 'recordIds'>,
  status: AssignmentStatus,
): NotificationInput {
  return {
    type: 'ASSIGN_DECIDED',
    data: {
      requestId: row.id,
      status,
      count: row.recordIds.length,
      kind: row.kind,
      ...(SUPPORT_KINDS.includes(row.kind) && { leadId: row.recordIds[0] }),
    },
    link: SUPPORT_KINDS.includes(row.kind)
      ? `/leads/${row.recordIds[0]}?tab=support`
      : '/assignment-requests',
  };
}
