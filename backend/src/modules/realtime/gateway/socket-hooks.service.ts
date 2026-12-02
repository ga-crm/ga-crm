import { Injectable } from '@nestjs/common';
import type { IncomingHttpHeaders } from 'node:http';
import type { SocketData } from '../shared/realtime.types.js';

/** Handshake refusals, read by the browser as `connect_error` messages. */
export const HandshakeError = {
  Origin: 'forbidden_origin',
  Unauthenticated: 'unauthenticated',
} as const;

/** Who a socket belongs to, as the handshake establishes it. */
export type SocketIdentity = Pick<
  SocketData,
  'userId' | 'tenantId' | 'tokenHash' | 'memberNo'
>;

/**
 * Decides who a new socket belongs to from its handshake headers, or throws an Error whose message
 * is a HandshakeError to refuse it.
 */
export type SocketAuthenticator = (
  headers: IncomingHttpHeaders,
) => Promise<SocketIdentity>;

/** What the presence module does when a socket of a GA member opens, beats or closes. */
export interface SocketPresence {
  heartbeat(
    tenantId: string,
    memberNo: number,
    active: boolean,
    now?: number,
  ): Promise<void>;
  publish(tenantId: string, now?: number): Promise<void>;
  disconnected(
    tenantId: string,
    userId: string,
    memberNo: number,
  ): Promise<void>;
}

/** Which of these session token hashes still hold (USER-17). */
export type SessionCheck = (tokenHashes: string[]) => Promise<Set<string>>;

/** The other members of a conversation who should see that this user is typing. */
export type TypingAudience = (
  tenantId: string,
  conversationId: string,
  userId: string,
) => Promise<string[]>;

/**
 * The gateway and the session sweep need the session (auth), presence and conversation members
 * (chat), but those modules announce their own changes through realtime. So realtime declares what
 * it needs here and each of them registers at start-up instead of being imported
 * (docs/kien-truc-backend.md, section 6.2). Sockets only connect once the app listens, after every
 * module has registered.
 */
@Injectable()
export class SocketHooksService {
  private authenticator?: SocketAuthenticator;
  private sessionCheck?: SessionCheck;
  private presence?: SocketPresence;
  private typingAudience?: TypingAudience;

  /** The auth module: the session cookie decides who the socket belongs to (USER-18). */
  onHandshake(authenticator: SocketAuthenticator): void {
    this.authenticator = authenticator;
  }

  /** The auth module: which sessions of open sockets still hold. */
  onSessionCheck(check: SessionCheck): void {
    this.sessionCheck = check;
  }

  /** The presence module: online, idle and offline follow the sockets. */
  onPresence(presence: SocketPresence): void {
    this.presence = presence;
  }

  /** The chat module: who hears that someone is typing (C2). */
  onTyping(audience: TypingAudience): void {
    this.typingAudience = audience;
  }

  /** With nobody to vouch for the session, every socket is refused. */
  admit(headers: IncomingHttpHeaders): Promise<SocketIdentity> {
    if (!this.authenticator)
      return Promise.reject(new Error(HandshakeError.Unauthenticated));
    return this.authenticator(headers);
  }

  /** With nobody to vouch for the sessions, none holds and every socket ends. */
  async validSessions(tokenHashes: string[]): Promise<Set<string>> {
    return this.sessionCheck ? this.sessionCheck(tokenHashes) : new Set();
  }

  /** The registered presence, if any; without it sockets change nobody's presence. */
  presenceOf(): SocketPresence | undefined {
    return this.presence;
  }

  /** Without the chat module, nobody hears typing. */
  async typingTargets(
    tenantId: string,
    conversationId: string,
    userId: string,
  ): Promise<string[]> {
    return this.typingAudience
      ? this.typingAudience(tenantId, conversationId, userId)
      : [];
  }
}
