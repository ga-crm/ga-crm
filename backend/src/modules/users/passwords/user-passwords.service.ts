import { HttpStatus, Injectable } from '@nestjs/common';
import type { EntityManager } from 'typeorm';
import { hashPassword } from '../../../common/crypto.js';
import { ApiException, ErrorCode } from '../../../common/errors.js';
import { assertStrongPassword } from '../../../common/password-policy.js';
import type { Actor, Scope } from '../../../common/rbac.js';
import { TenantDb } from '../../../core/tenancy/tenant-db.js';
import { AuditAction, AuditService } from '../../audit/audit.api.js';
import { AccountLinksService } from '../shared/account-links.service.js';
import { assertCanManageHead, userOr404 } from '../shared/user.access.js';
import { UserStatus } from '../shared/user.entities.js';
import type { User } from '../shared/user.entities.js';
import { updateUser } from '../shared/user.queries.js';

/** An administrator sets someone's password or makes them a reset link (USER-16). */
@Injectable()
export class UserPasswordsService {
  constructor(
    private readonly tenantDb: TenantDb,
    private readonly audit: AuditService,
    private readonly links: AccountLinksService,
  ) {}

  /** An administrator sets the password directly. The user is signed out of every device (USER-10). */
  async setPassword(
    scope: Scope,
    actor: Actor,
    id: string,
    password: string,
  ): Promise<void> {
    assertStrongPassword(password);
    const passwordHash = await hashPassword(password);
    await this.tenantDb.run(scope, async (db) => {
      const user = await this.getResettableUser(scope, actor, id, db);
      assertStrongPassword(password, user);
      await updateUser(
        db,
        { id: user.id, tenantId: scope.tenantId },
        { passwordHash, authVersion: user.authVersion + 1 },
      );
      const links = this.links.get();
      await links.endSessions(user.id, db);
      await links.dropPasswordResets(scope, user.id, db);
      await this.audit.record(
        {
          tenantId: scope.tenantId,
          userId: actor.id,
          action: AuditAction.Update,
          entity: 'user',
          entityId: user.id,
          meta: { fields: ['password'] },
        },
        db,
      );
    });
  }

  /** USER-16: a one-hour single-use link. It is copied by hand until email sending exists. */
  async createPasswordReset(
    scope: Scope,
    actor: Actor,
    id: string,
  ): Promise<string> {
    return this.tenantDb.run(scope, async (db) => {
      const user = await this.getResettableUser(scope, actor, id, db);
      const resetUrl = await this.links
        .get()
        .issuePasswordReset(scope, user.id, actor.id, db);
      await this.audit.record(
        {
          tenantId: scope.tenantId,
          userId: actor.id,
          action: AuditAction.Create,
          entity: 'password_reset',
          entityId: user.id,
        },
        db,
      );
      return resetUrl;
    });
  }

  private async getResettableUser(
    scope: Scope,
    actor: Actor,
    id: string,
    db: EntityManager,
  ): Promise<User> {
    const user = await userOr404(db, scope, id);
    assertCanManageHead(actor, user.roles);
    // Changing your own password goes through the current-password check instead
    if (user.id === actor.id)
      throw new ApiException(HttpStatus.CONFLICT, ErrorCode.CannotResetSelf);
    if (user.status === UserStatus.Invited)
      throw new ApiException(HttpStatus.CONFLICT, ErrorCode.InvitePending);
    if (
      user.status === UserStatus.Disabled ||
      user.status === UserStatus.Archived
    )
      throw new ApiException(HttpStatus.CONFLICT, ErrorCode.UserDisabled);
    return user;
  }
}
