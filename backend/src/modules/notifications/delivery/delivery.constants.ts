/**
 * Section 2.2: the outbox topic of a notification a request asks for. The row carries the
 * recipients' ids, the type, the link and the notification's data (counts and ids, NTF-4); the
 * worker makes the notifications.
 */
export const NOTIFICATION_REQUESTED = 'notification.requested';

/** The outbox id claimed in notice_keys with the notifications it made (section 5.5). */
export const outboxNoticeKey = (outboxId: string): string =>
  `outbox:${outboxId}`;
