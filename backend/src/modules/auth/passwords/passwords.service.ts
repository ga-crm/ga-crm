import { HttpStatus, Injectable } from '@nestjs/common';
import {
  hashPassword,
  sha256,
  verifyPassword,
} from '../../../common/crypto.js';
import { ApiException, ErrorCode } from '../../../common/errors.js';
import { assertStrongPassword } from '../../../common/password-policy.js';
import type { Actor } from '../../../common/rbac.js';
import { afterCommit } from '../../../core/persistence/after-commit.js';
import { ActorDb } from '../../../core/tenancy/actor-db.js';
import { PlatformDb } from '../../../core/tenancy/platform-db.js';
import { AuditAction, AuditService } from '../../audit/audit.api.js';
import { RealtimeService } from '../../realtime/realtime.api.js';
import { LoginGuardService } from '../sign-in/login-guard.service.js';
import { deleteSessionsOfUser } from '../sign-in/sessions.queries.js';
import { SessionsService } from '../sign-in/sessions.service.js';
import type {
  ChangePasswordDto,
  PasswordResetInfoDto,
  ResetPasswordDto,
} from './passwords.dto.js';
import {
  activeAccountEmail,
  ownPassword,
  setOwnPassword,
  setResetPassword,
} from '../../users/users.api.js';
import {
  consumePasswordReset,
  deletePasswordResetsOfUser,
  livePasswordResetUser,
} from './passwords.queries.js';

/** Changing one's own password, and the reset link (USER-16). */
@Injectable()
export class PasswordsService {
  constructor(
    private readonly platformDb: PlatformDb,
    private readonly actorDb: ActorDb,
    private readonly audit: AuditService,
    private readonly loginGuard: LoginGuardService,
    private readonly sessions: SessionsService,
    private readonly realtime: RealtimeService,
  ) {}

  /** Signs out every other device, as disabling does (USER-10), and returns a new session for this one. */
  async changePassword(actor: Actor, dto: ChangePasswordDto): Promise<string> {
    const guardKey = `change-password:${actor.id}`;
    const slots = await this.loginGuard.reserve(guardKey);

    const user = await this.actorDb.run(actor, (db) =>
      ownPassword(db, actor.id),
    );
    if (
      !user?.password_hash ||
      !(await verifyPassword(dto.currentPassword, user.password_hash))
    ) {
      await this.loginGuard.failed(guardKey);
      throw new ApiException(
        HttpStatus.BAD_REQUEST,
        ErrorCode.InvalidCurrentPassword,
      );
    }
    await this.loginGuard.succeeded(guardKey, slots);
    if (dto.currentPassword === dto.newPassword)
      throw new ApiException(
        HttpStatus.BAD_REQUEST,
        ErrorCode.PasswordUnchanged,
      );
    assertStrongPassword(dto.newPassword, user);

    const passwordHash = await hashPassword(dto.newPassword);
    return this.actorDb.run(actor, async (db) => {
      await setOwnPassword(db, user.id, passwordHash);
      await deleteSessionsOfUser(db, user.id);
      await deletePasswordResetsOfUser(db, user.id);
      afterCommit(db, () => this.realtime.recheckUsers([user.id]));
      const token = await this.sessions.createSession(user, db);
      await this.audit.record(
        {
          tenantId: user.tenant_id,
          userId: user.id,
          action: AuditAction.Update,
          entity: 'user',
          entityId: actor.id,
          meta: { fields: ['password'] },
        },
        db,
      );
      return token;
    });
  }

  /** USER-16: shows whose password the link resets. Spec section 17.2 uses invite_invalid for a bad token. */
  async getPasswordReset(token: string): Promise<PasswordResetInfoDto> {
    const user = await this.platformDb.run('password-reset', async (db) => {
      const userId = await livePasswordResetUser(db, sha256(token));
      return userId ? activeAccountEmail(db, userId) : undefined;
    });
    if (!user)
      throw new ApiException(HttpStatus.NOT_FOUND, ErrorCode.InviteInvalid);
    return { email: user.email };
  }

  /** USER-16: single use. Signs the user out of every device. */
  async resetPassword(dto: ResetPasswordDto): Promise<void> {
    // Hashing is expensive, so a made-up token must not get that far
    await this.getPasswordReset(dto.token);
    assertStrongPassword(dto.password);
    const passwordHash = await hashPassword(dto.password);
    await this.platformDb.run('password-reset', async (db) => {
      const reset = await consumePasswordReset(db, sha256(dto.token));
      if (!reset)
        throw new ApiException(HttpStatus.NOT_FOUND, ErrorCode.InviteInvalid);
      const updated = await setResetPassword(db, reset.user_id, passwordHash);
      if (!updated)
        throw new ApiException(HttpStatus.NOT_FOUND, ErrorCode.InviteInvalid);
      // Throwing rolls the transaction back, so the link stays usable for a better password
      assertStrongPassword(dto.password, updated);

      await deleteSessionsOfUser(db, reset.user_id);
      afterCommit(db, () => this.realtime.recheckUsers([reset.user_id]));
      await this.audit.record(
        {
          tenantId: reset.tenant_id,
          userId: reset.user_id,
          action: AuditAction.Update,
          entity: 'user',
          entityId: reset.user_id,
          meta: { fields: ['password'], via: 'reset_link' },
        },
        db,
      );
    });
  }
}
