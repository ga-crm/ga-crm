/**
 * Chapter 15 (NTF): what can be notified and when. Pure functions, so the scheduler and the tests
 * share them.
 */

/** NTF-2: the events this build notifies. AI budget waits for the AI slice. */
export const NOTIFICATION_TYPES = [
  'LEAD_ASSIGNED',
  /** Decided 26/11/2026: being asked to support a lead */
  'LEAD_SUPPORT',
  /** Decided 27/11/2026: an assignment waits for the GA director, and the director's answer */
  'ASSIGN_REQUESTED',
  'ASSIGN_DECIDED',
  'CLIENT_ASSIGNED',
  'LEAD_COMMENT',
  'CLIENT_COMMENT',
  'MENTION',
  'TASK_DUE',
  'APPOINTMENT_SOON',
  'LEAD_DEADLINE_SOON',
  /** Decided 22/12/2026 (owner): leads past the care cadence of their care result, and a line's count */
  'LEAD_CARE_DUE',
  'TEAM_CARE_DUE',
  /** Decided 22/12/2026 (owner): leads past their promised day with no care logged, and a line's count */
  'LEAD_NEXT_MISSED',
  'TEAM_NEXT_MISSED',
  'TASKS_OVERDUE',
  'TEAM_OVERDUE',
  /** Decided 09/12/2026, 23/12/2026: what an agent does, for the UM and BM above them */
  'TEAM_CONTACT',
  'TEAM_LEAD',
  'TEAM_CLIENT',
  /** Decided 15/12/2026, 23/12/2026: a comment, for the author's managers; a UM's or BM's, for the director and Admin too */
  'TEAM_COMMENT',
  /** Decided 10/12/2026: a client file named product codes the catalogue lacks; one per import */
  'PRODUCT_CODES_PENDING',
  /** Decided 11/12/2026: a file sent for review, and its approval, refusal or deletion */
  'IMPORT_REVIEW',
  /** Decided 23/12/2026: the linked Google Sheet of leads stopped, for the director and Admin */
  'SHEET_SYNC',
  'CLIENT_SIGNALS',
  'INVITE_ACCEPTED',
  'FORM_REREGISTERED',
  /** Chat (C4, K6): messages left unread 5 minutes, and being @mentioned in a group */
  'CHAT_UNREAD',
  'CHAT_MENTION',
  /** Open question 12e: someone left with open leads or clients in their name */
  'DEPARTED_WORK',
  /** Slice 7f (decided 30/11/2026): the assistant finished a piece of work the person switched on */
  'AI_AUTOMATION',
  /** Decided 17/12/2026: someone in the GA sent feedback on the platform, for the GA director */
  'FEEDBACK_NEW',
] as const;
export type NotificationType = (typeof NOTIFICATION_TYPES)[number];

/**
 * Decided 16/12/2026 (owner): each notice belongs to a group, named after the menu group whose hue
 * it shows, and the list filters by group. `review` is what waits for a decision.
 */
export const NOTICE_GROUPS = [
  'sales',
  'work',
  'team',
  'review',
  'comms',
] as const;
export type NoticeGroup = (typeof NOTICE_GROUPS)[number];
const GROUP_OF: Record<NotificationType, NoticeGroup> = {
  LEAD_ASSIGNED: 'sales',
  LEAD_SUPPORT: 'sales',
  LEAD_COMMENT: 'sales',
  CLIENT_ASSIGNED: 'sales',
  CLIENT_COMMENT: 'sales',
  MENTION: 'sales',
  LEAD_DEADLINE_SOON: 'sales',
  LEAD_CARE_DUE: 'sales',
  LEAD_NEXT_MISSED: 'sales',
  CLIENT_SIGNALS: 'sales',
  FORM_REREGISTERED: 'sales',
  AI_AUTOMATION: 'sales',
  TASK_DUE: 'work',
  TASKS_OVERDUE: 'work',
  APPOINTMENT_SOON: 'work',
  TEAM_OVERDUE: 'team',
  TEAM_CARE_DUE: 'team',
  TEAM_NEXT_MISSED: 'team',
  TEAM_CONTACT: 'team',
  TEAM_LEAD: 'team',
  TEAM_CLIENT: 'team',
  TEAM_COMMENT: 'team',
  DEPARTED_WORK: 'team',
  INVITE_ACCEPTED: 'team',
  ASSIGN_REQUESTED: 'review',
  ASSIGN_DECIDED: 'review',
  IMPORT_REVIEW: 'review',
  SHEET_SYNC: 'review',
  PRODUCT_CODES_PENDING: 'review',
  CHAT_UNREAD: 'comms',
  CHAT_MENTION: 'comms',
  FEEDBACK_NEW: 'team',
};
export const groupOf = (type: string): NoticeGroup =>
  GROUP_OF[type as NotificationType] ?? 'sales';
export const typesOf = (group: NoticeGroup): NotificationType[] =>
  NOTIFICATION_TYPES.filter((type) => GROUP_OF[type] === group);

/** NTF-1: only the in-app channel exists so far; push and email digest come later. */
export const NOTIFICATION_CHANNELS = ['inApp'] as const;

/** NTF-3: per user, per event and channel. Anything missing is on. */
export type NotificationPrefs = Partial<
  Record<NotificationType, { inApp?: boolean }>
>;

/**
 * Decided 15/12/2026 (owner): events nobody can turn off, because whoever is told of them must see
 * them ("bắt buộc hiển thị"). Who is told: `notice-roles.rules.ts`.
 */
export const ALWAYS_ON: readonly NotificationType[] = ['TEAM_COMMENT'];

export const wantsInApp = (
  prefs: NotificationPrefs | undefined,
  type: NotificationType,
): boolean => ALWAYS_ON.includes(type) || prefs?.[type]?.inApp !== false;

/**
 * What a notice carries: counts and ids (NTF-4). Decided 16/12/2026 (owner): `ids` holds the leads
 * or clients a team notice is about, newest first, so opening it lists them.
 */
export type NoticeData = Record<string, string | number | string[]>;
/** Decided 16/12/2026: the most leads or clients one notice keeps. */
export const NOTICE_RECORDS_MAX = 100;
/** Decided 16/12/2026: what the `ids` of a notice are, by its type. */
export const recordTable = (type: string): 'leads' | 'clients' =>
  type === 'TEAM_CLIENT' ? 'clients' : 'leads';

/** Section 18.7: notifications are kept 180 days, then the nightly clean-up deletes them. */
export const RETENTION_DAYS = 180;
/**
 * Decided 11/11/2026 (slice 6d): a de-duplication key in `notice_keys` is kept 60 days. The
 * longest window a key guards is 8 days (a premium due within 7 days, SIG-2); the others are hours
 * or one day, and an `outbox:<id>` key only has to outlive the job's retries.
 */
export const NOTICE_KEY_DAYS = 60;
/** TASK-7: a due task is still reminded if the server was down up to this long. */
export const DUE_LOOKBACK_MS = 2 * 3_600_000;
/** TASK-7: 15 minutes before an appointment. */
export const APPOINTMENT_NOTICE_MS = 15 * 60_000;
/** NTF-2 "lead sắp quá hạn": warn this long before the contact deadline (LEAD-29). */
export const DEADLINE_WARNING_MS = 4 * 3_600_000;
/** SIG-2 */
export const PREMIUM_DUE_DAYS = 7;
export const BIRTHDAY_DAYS = 3;

/** SIG-2: `dd/mm` for today and the next `days` days, how Success writes a birthday. */
export function nextDayMonths(today: string, days: number): string[] {
  const start = Date.parse(`${today}T00:00:00Z`);
  return Array.from({ length: days + 1 }, (_, index) => {
    const day = new Date(start + index * 86_400_000).toISOString();
    return `${day.slice(8, 10)}/${day.slice(5, 7)}`;
  });
}
