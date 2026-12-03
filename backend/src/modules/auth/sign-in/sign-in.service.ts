import { HttpStatus, Injectable } from '@nestjs/common';
import {
  generateToken,
  hashPassword,
  sha256,
  verifyPassword,
} from '../../../common/crypto.js';
import { ApiException, ErrorCode } from '../../../common/errors.js';
import type { Actor } from '../../../common/rbac.js';
import { afterCommit } from '../../../core/persistence/after-commit.js';
import { ActorDb } from '../../../core/tenancy/actor-db.js';
import { PlatformDb } from '../../../core/tenancy/platform-db.js';
import { AuditAction, AuditService } from '../../audit/audit.api.js';
import { RealtimeService } from '../../realtime/realtime.api.js';
import { LoginGuardService } from './login-guard.service.js';
import { SessionsService } from './sessions.service.js';
import type { SessionResult } from './sessions.service.js';
import { markSignedIn, signInAccount } from '../../users/users.api.js';
import {
  deleteOtherSessions,
  deleteSessionByToken,
} from './sessions.queries.js';
import type { SignInDto } from './sign-in.dto.js';

// Compared against when the email is unknown, so response time does not reveal which emails exist
const DUMMY_PASSWORD_HASH = await hashPassword(generateToken());

/** USER-16: signing in with a password, and signing out. */
@Injectable()
export class SignInService {
  constructor(
    private readonly platformDb: PlatformDb,
    private readonly actorDb: ActorDb,
    private readonly audit: AuditService,
    private readonly loginGuard: LoginGuardService,
    private readonly sessions: SessionsService,
    private readonly realtime: RealtimeService,
  ) {}

  /** USER-16. `previousToken` is the session cookie the browser still holds, which this replaces. */
  async signIn(dto: SignInDto, previousToken?: string): Promise<SessionResult> {
    const guardKey = `signin:${dto.email}`;
    const slots = await this.loginGuard.reserve(guardKey);

    const user = await this.platformDb.run('sign-in', async (db) =>
      this.sessions.actorRowOf(db, await signInAccount(db, dto.email)),
    );
    const passwordMatches = await verifyPassword(
      dto.password,
      user?.password_hash ?? DUMMY_PASSWORD_HASH,
    );
    const actor = user && passwordMatches ? this.sessions.actorOf(user) : null;

    if (!user || !actor) {
      await this.loginGuard.failed(guardKey);
      await this.platformDb.run('sign-in', (db) =>
        this.audit.record(
          {
            tenantId: user?.tenant_id,
            userId: user?.id,
            action: AuditAction.LoginFailed,
            entity: 'session',
          },
          db,
        ),
      );
      throw new ApiException(
        HttpStatus.UNAUTHORIZED,
        ErrorCode.InvalidCredentials,
      );
    }

    const token = await this.platformDb.run('sign-in', async (db) => {
      // Verifying takes a moment. A reset or disable in that moment must win: this write only
      // matches the state that was verified, and waits for any transaction changing that row.
      if (!(await markSignedIn(db, user)))
        throw new ApiException(
          HttpStatus.UNAUTHORIZED,
          ErrorCode.InvalidCredentials,
        );
      // USER-16: with MFA on, the session opens only after the code
      const created = await this.sessions.createSession(
        user,
        db,
        user.mfa_enabled,
      );
      await this.audit.record(
        {
          tenantId: user.tenant_id,
          userId: user.id,
          action: AuditAction.Login,
          entity: 'session',
          ...(user.mfa_enabled && { meta: { mfa: 'pending' } }),
        },
        db,
      );
      return created;
    });

    await this.loginGuard.succeeded(guardKey, slots);
    await this.platformDb.run('session', async (db) => {
      if (previousToken) await deleteSessionByToken(db, sha256(previousToken));
      await this.sessions.pruneSessions(user.id, db);
    });
    return { actor, token, mfaPending: user.mfa_enabled };
  }

  /** Lets a user who suspects a stolen session end all the others. */
  async signOutOthers(token: string, actor: Actor): Promise<void> {
    await this.actorDb.run(actor, async (db) => {
      await deleteOtherSessions(db, actor.id, sha256(token));
      afterCommit(db, () => this.realtime.recheckUsers([actor.id]));
      await this.audit.record(
        {
          tenantId: actor.tenantId,
          userId: actor.id,
          action: AuditAction.Logout,
          entity: 'session',
          meta: { scope: 'other_devices' },
        },
        db,
      );
    });
  }

  async signOut(token: string, actor: Actor): Promise<void> {
    await this.actorDb.run(actor, async (db) => {
      await deleteSessionByToken(db, sha256(token));
      afterCommit(db, () => this.realtime.recheckUsers([actor.id]));
      await this.audit.record(
        {
          tenantId: actor.tenantId,
          userId: actor.id,
          action: AuditAction.Logout,
          entity: 'session',
        },
        db,
      );
    });
  }
}
