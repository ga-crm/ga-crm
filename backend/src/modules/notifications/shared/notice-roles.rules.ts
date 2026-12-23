import { Role } from '../../../common/rbac.js';
import type { NotificationType } from './notification.rules.js';
import { NOTIFICATION_TYPES } from './notification.rules.js';

/**
 * Decided 23/12/2026 (owner): what each role hears, in place of "everything about an agent reaches
 * UM, BM, Admin and the director" (22/12/2026). Someone with several roles hears as the highest.
 *
 * - `AGENT` (FC): their own reminders and what they are handed, comments, mentions and messages.
 * - `MANAGER` (UM, BM): the same, and every update of the agents below them on the tree.
 * - `WATCHER` (GA director, Admin): comments of UM and BM on the customers of others, and the
 *   morning counts of late leads; not each update of an agent.
 */
export type NoticeReader = 'AGENT' | 'MANAGER' | 'WATCHER';

export function readerOf(roles: readonly string[]): NoticeReader {
  if (roles.includes(Role.GAD) || roles.includes(Role.Admin)) return 'WATCHER';
  if (roles.includes(Role.BM) || roles.includes(Role.UM)) return 'MANAGER';
  return 'AGENT';
}

/** One notice per thing an agent below does: for their line managers only. */
const LINE_UPDATES: readonly NotificationType[] = [
  'TEAM_CONTACT',
  'TEAM_LEAD',
  'TEAM_CLIENT',
];

const NOT_FOR: Record<NoticeReader, readonly NotificationType[]> = {
  AGENT: [
    ...LINE_UPDATES,
    'TEAM_COMMENT',
    'TEAM_OVERDUE',
    'TEAM_CARE_DUE',
    'TEAM_NEXT_MISSED',
    // Not a reminder of an appointment or a task, nor something handed over
    'CLIENT_SIGNALS',
    'FORM_REREGISTERED',
    'AI_AUTOMATION',
    'SHEET_SYNC',
  ],
  // The Google Sheet is set up by the director and Admin only (decided 23/12/2026)
  MANAGER: ['SHEET_SYNC'],
  WATCHER: LINE_UPDATES,
};

/** The events people of these roles are not told of; the list leaves out old ones too. */
export const typesNotFor = (
  roles: readonly string[],
): readonly NotificationType[] => NOT_FOR[readerOf(roles)];

export const hearsType = (
  roles: readonly string[],
  type: NotificationType,
): boolean => !typesNotFor(roles).includes(type);

export const typesFor = (roles: readonly string[]): NotificationType[] =>
  NOTIFICATION_TYPES.filter((type) => hearsType(roles, type));

/**
 * The director and Admin hear a comment when a UM or BM writes it on a customer someone else looks
 * after; a FC's comment stops at the FC's line managers.
 */
export const watchersHearComment = (
  authorRoles: readonly string[],
  ofOthers: boolean,
): boolean => ofOthers && readerOf(authorRoles) === 'MANAGER';
