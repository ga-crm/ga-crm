import { Role } from '../../../common/rbac.js';
import type { Actor } from '../../../common/rbac.js';
import type { NotificationInput } from '../../notifications/notifications.api.js';
import type {
  AssignmentKind,
  AssignmentStatus,
  RequestRow,
} from './assignment-requests.types.js';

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

/** Decided 27/11/2026: the GA director assigns customers outright; everyone else asks them. */
export const assignsOutright = (actor: Pick<Actor, 'roles'>): boolean =>
  actor.roles.includes(Role.GAD);

/** Decided 29/11/2026: the director decides every request; Admin also answers requests for a supporter. */
export const decides = (
  actor: Pick<Actor, 'roles'>,
  kind: AssignmentKind,
): boolean =>
  actor.roles.includes(Role.GAD) ||
  (kind === 'SUPPORT' && actor.roles.includes(Role.Admin));

/** A request for a supporter goes to Admin too, who also picks supporters (decided 29/11/2026). */
export const decidersOf = (kind: AssignmentKind): string[] =>
  kind === 'SUPPORT' ? ['GAD', 'ADMIN'] : ['GAD'];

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
