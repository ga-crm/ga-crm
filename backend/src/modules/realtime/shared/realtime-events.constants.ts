/**
 * Events the API pushes to browsers (docs/thiet-ke-he-thong.md section 9.2). Payloads carry an
 * event type and ids only: the browser reads the data again through REST, so masking and permission
 * checks stay in one place.
 */
export const RealtimeEvent = {
  /** A notification was created for this user. */
  NotificationNew: 'notification.new',
  /** This user marked notifications read, possibly in another tab. */
  NotificationRead: 'notification.read',
  /** Who came online, went idle or went offline in the GA: `{online, idle, offline}`, user ids. */
  PresenceChanged: 'presence.changed',
  /** C2: a new message, in full (members see the same text, so nothing needs masking). */
  ChatMessage: 'chat.message',
  /** A message was edited or recalled: `{conversationId, seq}`. */
  ChatUpdated: 'chat.updated',
  /** A member read up to `seq`: `{conversationId, userId, seq}`. */
  ChatRead: 'chat.read',
  /** Name, members or this user's settings of a conversation changed: `{conversationId}`. */
  ChatConversation: 'chat.conversation',
  /** Someone is typing: `{conversationId, userId}`; not stored, lasts a few seconds. */
  ChatTyping: 'chat.typing',
  /** Open question I: how far a batched import got: `{importId, done, total, failedBatches, failedRows, finished}`. */
  ImportProgress: 'import.progress',
  /** Home charts: lead data of the GA changed; at most one every 5 seconds per GA, no payload. */
  DashboardChanged: 'dashboard.changed',
  /** The session behind this socket ended (signed out, disabled, suspended); sent just before disconnecting. */
  SessionEnded: 'session.ended',
} as const;

export type RealtimeEventName =
  (typeof RealtimeEvent)[keyof typeof RealtimeEvent];

export const userRoom = (userId: string) => `user:${userId}`;
export const tenantRoom = (tenantId: string) => `tenant:${tenantId}`;

/** Sent by the browser every 30 seconds, and at once when the tab goes idle or active. */
export const HEARTBEAT = 'presence.heartbeat';

/** Sent while the person types in a conversation, at most every 3 seconds. */
export const TYPING = 'chat.typing';

/**
 * The Redis channel prefix of the Socket.IO adapter. Pub/sub ignores the database number of the
 * URL, so two apps on different databases of one Redis would hear each other and wait on each
 * other's `fetchSockets` answers. Database 0, where production runs, keeps the library default;
 * another database gets its own prefix (the integration suite runs one app per database).
 */
export const adapterKey = (redisUrl: string): string => {
  const db = Number(new URL(redisUrl).pathname.slice(1) || 0);
  return db ? `socket.io-db${db}` : 'socket.io';
};
