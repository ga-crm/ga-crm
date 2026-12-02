import type { Server, Socket } from 'socket.io';
import { HEARTBEAT, TYPING } from './realtime-events.constants.js';
import type { RealtimeEventName } from './realtime-events.constants.js';

/** What the handshake learned about the socket's session; also readable from other instances. */
export interface SocketData {
  userId: string;
  tenantId: string | null;
  /** sha256 of the session token, as stored in `sessions.token_hash` (never the token itself). */
  tokenHash: string;
  /** The user's bit in the GA's presence bitmaps; none for platform staff. */
  memberNo?: number;
  /** Last accepted typing event, for the per-socket rate limit. */
  typedAt?: number;
  /** Last accepted heartbeat, for the per-socket rate limit. */
  beatAt?: number;
  /** Whether the last heartbeat said the person was using the tab. */
  active?: boolean;
}

/** What the browser sends with HEARTBEAT. */
export interface HeartbeatPayload {
  active?: unknown;
}

/** What the browser sends with TYPING. */
export interface TypingPayload {
  conversationId?: unknown;
}

/** Browsers only send heartbeats; everything else flows from the server. */
export type RealtimePayload = object;
type ServerToClient = Record<
  RealtimeEventName,
  (payload: RealtimePayload) => void
>;
type ClientToServer = {
  [HEARTBEAT]: (payload: HeartbeatPayload) => void;
  [TYPING]: (payload: TypingPayload) => void;
};

export type RealtimeServer = Server<
  ClientToServer,
  ServerToClient,
  Record<string, never>,
  SocketData
>;
export type RealtimeSocket = Socket<
  ClientToServer,
  ServerToClient,
  Record<string, never>,
  SocketData
>;
