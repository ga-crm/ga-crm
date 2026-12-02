import { Injectable } from '@nestjs/common';
import type { OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { IncomingHttpHeaders } from 'node:http';
import { sha256 } from '../../../common/crypto.js';
import type { Env } from '../../../config/env.validation.js';
import {
  HandshakeError,
  SocketHooksService,
} from '../../realtime/realtime.api.js';
import type { SocketIdentity } from '../../realtime/realtime.api.js';
import { allowedOrigins } from '../shared/auth.guard.js';
import { readSessionTokenFromHeader } from '../shared/session-cookie.util.js';
import { SessionsService } from './sessions.service.js';

/**
 * The realtime gateway asks this module who a new socket belongs to, and its sweep which sessions
 * still hold; it registers here at start-up rather than importing auth, which announces sign-outs
 * through realtime (docs/kien-truc-backend.md, section 6.2).
 */
@Injectable()
export class SocketSessionService implements OnModuleInit {
  private readonly origins: Set<string>;

  constructor(
    private readonly sessions: SessionsService,
    private readonly hooks: SocketHooksService,
    private readonly config: ConfigService<Env, true>,
  ) {
    this.origins = allowedOrigins(config);
  }

  onModuleInit(): void {
    this.hooks.onHandshake((headers) => this.admit(headers));
    this.hooks.onSessionCheck((hashes) => this.sessions.validTokens(hashes));
  }

  /**
   * USER-18 and section 9.2: the session cookie decides who the socket belongs to, exactly as for
   * REST. Browsers always send Origin on a WebSocket, so a foreign one is refused (cross-site
   * WebSocket hijacking); a client without Origin is not a browser and carries no ambient cookie.
   */
  async admit(headers: IncomingHttpHeaders): Promise<SocketIdentity> {
    const origin = headers.origin;
    if (origin && !this.origins.has(origin))
      throw new Error(HandshakeError.Origin);

    const token = readSessionTokenFromHeader(headers.cookie, this.config);
    const result = await this.sessions.authenticate(token);
    // USER-16: a session still waiting for its MFA code, or one that must set MFA up, gets nothing
    if (!token || !result || result.mfa) {
      throw new Error(HandshakeError.Unauthenticated);
    }
    return {
      userId: result.actor.id,
      tenantId: result.actor.tenantId,
      tokenHash: sha256(token),
      memberNo: result.actor.memberNo,
    };
  }
}
