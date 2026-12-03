import { HttpStatus, Injectable } from '@nestjs/common';
import { sha256 } from '../../../common/crypto.js';
import { ApiException, ErrorCode } from '../../../common/errors.js';
import { PlatformDb } from '../../../core/tenancy/platform-db.js';
import { AuditAction, AuditService } from '../../audit/audit.api.js';
import { devAccounts, stampSignIn } from '../../users/users.api.js';
import type { DevAccount } from '../../users/users.api.js';
import { findActorRow } from '../sign-in/actor.queries.js';
import { deleteSessionByToken } from '../sign-in/sessions.queries.js';
import { SessionsService } from '../sign-in/sessions.service.js';
import type { SessionResult } from '../sign-in/sessions.service.js';

/**
 * The account switcher for testing. The controller refuses unless DEV_ACCOUNT_SWITCHER is on, and
 * the API refuses to start with it on in production.
 */
@Injectable()
export class DevSwitchService {
  constructor(
    private readonly platformDb: PlatformDb,
    private readonly audit: AuditService,
    private readonly sessions: SessionsService,
  ) {}

  /** Development only: every account of every GA, for the account switcher. */
  async accounts(): Promise<DevAccount[]> {
    return this.platformDb.run('dev-switcher', (db) => devAccounts(db));
  }

  /**
   * Development only: opens a session for any active account without its password or MFA code, so
   * a tester can move between roles quickly. Audited as a sign-in with `via: dev-switch`.
   */
  async switchTo(
    userId: string,
    previousToken?: string,
  ): Promise<SessionResult> {
    const token = await this.platformDb.run('dev-switcher', async (db) => {
      const user = await findActorRow(db, userId);
      if (!user || !this.sessions.actorOf(user))
        throw new ApiException(
          HttpStatus.UNAUTHORIZED,
          ErrorCode.InvalidCredentials,
        );
      await stampSignIn(db, user.id);
      const created = await this.sessions.createSession(user, db);
      await this.audit.record(
        {
          tenantId: user.tenant_id,
          userId: user.id,
          action: AuditAction.Login,
          entity: 'session',
          meta: { via: 'dev-switch' },
        },
        db,
      );
      if (previousToken) await deleteSessionByToken(db, sha256(previousToken));
      await this.sessions.pruneSessions(user.id, db);
      return created;
    });
    const actor = await this.sessions.loadActor(userId);
    if (!actor)
      throw new ApiException(
        HttpStatus.UNAUTHORIZED,
        ErrorCode.InvalidCredentials,
      );
    return { actor, token };
  }
}
