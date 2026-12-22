/**
 * The face of the notifications module (docs/kien-truc-backend.md, section 6.1): what other modules may
 * use. Import from here, never from a file inside the module. The quiet hours (NTF-3) are part of
 * the GA settings: import them from tenants.api.ts.
 */
export { NotificationsService } from './delivery/notifications.service.js';
export type { NotificationInput } from './delivery/notifications.service.js';
export { NotificationsModule } from './notifications.module.js';
export { TeamActivityService } from './team/team-activity.service.js';
export { noticeRecords } from './inbox/inbox.queries.js';
export type { TeamActivity } from './team/team-activity.rules.js';
export { NotificationUsersService } from './shared/notification-users.service.js';
export type {
  ActiveUserRow,
  NotificationUsers,
  PrefsRow,
} from './shared/notification-users.service.js';
export type { NotificationType } from './shared/notification.rules.js';
export {
  APPOINTMENT_NOTICE_MS,
  BIRTHDAY_DAYS,
  DEADLINE_WARNING_MS,
  DUE_LOOKBACK_MS,
  PREMIUM_DUE_DAYS,
  nextDayMonths,
} from './shared/notification.rules.js';
