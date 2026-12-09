import { HttpStatus, Injectable } from '@nestjs/common';
import type { EntityManager } from 'typeorm';
import {
  ApiException,
  ErrorCode,
  mapDuplicateKey,
} from '../../../common/errors.js';
import type { Actor, Role, Scope } from '../../../common/rbac.js';
import { TenantDb } from '../../../core/tenancy/tenant-db.js';
import { UserAgentService } from '../../agents/agents.api.js';
import { AuditAction, AuditService } from '../../audit/audit.api.js';
import { PlanLimitsService } from '../../tenants/tenants.api.js';
import { AccountLinksService } from '../shared/account-links.service.js';
import {
  assertAgentCode,
  assertCanManageHead,
  assertNoNewDirector,
  hasHistory,
  userOr404,
} from '../shared/user.access.js';
import { User, UserStatus } from '../shared/user.entities.js';
import { createUser, deleteUser } from '../shared/user.queries.js';
import type { InviteUserDto } from './user-invitations.dto.js';

/** USER-1, USER-3, USER-5, USER-14: inviting someone, a new link, withdrawing the invite. */
@Injectable()
export class UserInvitationsService {
  constructor(
    private readonly tenantDb: TenantDb,
    private readonly planLimits: PlanLimitsService,
    private readonly audit: AuditService,
    private readonly agents: UserAgentService,
    private readonly links: AccountLinksService,
  ) {}

  /** USER-1: the tenant comes from the inviter's scope, never from the request body. */
  async invite(
    scope: Scope,
    actor: Actor,
    dto: InviteUserDto,
  ): Promise<{ user: User; inviteUrl: string; addedToTree: boolean }> {
    assertCanManageHead(actor, dto.roles);
    assertNoNewDirector(dto.roles);
    assertAgentCode(dto.roles, dto.agentCode);
    try {
      return await this.tenantDb.run(scope, async (db) => {
        // Section 5.2: the plan's number of users
        await this.planLimits.assertSeat(scope, db);
        await this.agents.assertNotRemoved(scope, dto.agentCode, db);
        const created = await this.createInvited(scope, actor.id, dto, db);
        // Decided 26/11/2026: a staff member added by hand joins the agent tree too
        const addedToTree = await this.agents.addForUser(
          scope,
          actor,
          { ...dto, agentCode: dto.agentCode ?? null },
          db,
        );
        await this.audit.record(
          {
            tenantId: scope.tenantId,
            userId: actor.id,
            action: AuditAction.Create,
            entity: 'user',
            entityId: created.user.id,
            meta: { roles: dto.roles },
          },
          db,
        );
        return { ...created, addedToTree };
      });
    } catch (error) {
      return mapDuplicateKey(error);
    }
  }

  /** Used by invite() and by TENANT-2 when a new tenant gets its first GA_HEAD. */
  async createInvited(
    scope: Scope,
    invitedBy: string,
    dto: { email: string; name: string; roles: Role[]; agentCode?: string },
    db: EntityManager,
  ): Promise<{ user: User; inviteUrl: string }> {
    const user = await createUser(db, {
      email: dto.email,
      name: dto.name,
      roles: dto.roles,
      agentCode: dto.agentCode ?? null,
      tenantId: scope.tenantId,
      status: UserStatus.Invited,
    });
    return {
      user,
      inviteUrl: await this.links
        .get()
        .issueInvitation(scope, user.id, invitedBy, db),
    };
  }

  /** USER-5 */
  resendInvite(scope: Scope, actor: Actor | null, id: string): Promise<string> {
    return this.tenantDb.run(scope, async (db) => {
      const user = await userOr404(db, scope, id);
      if (actor) assertCanManageHead(actor, user.roles);
      if (user.status !== UserStatus.Invited)
        throw new ApiException(HttpStatus.CONFLICT, ErrorCode.NotInvited);
      const links = this.links.get();
      await links.dropInvitations(scope, user.id, db);
      const inviteUrl = await links.issueInvitation(
        scope,
        user.id,
        actor?.id ?? null,
        db,
      );
      await this.audit.record(
        {
          tenantId: scope.tenantId,
          userId: actor?.id,
          action: AuditAction.Update,
          entity: 'invitation',
          entityId: user.id,
        },
        db,
      );
      return inviteUrl;
    });
  }

  /**
   * USER-14: the only hard delete. It removes a user who never accepted an invite and is referenced
   * by nothing. The database refuses any other delete (row-level security policy).
   */
  async revokeInvite(scope: Scope, actor: Actor, id: string): Promise<void> {
    await this.tenantDb.run(scope, async (db) => {
      const user = await userOr404(db, scope, id);
      assertCanManageHead(actor, user.roles);
      if (user.status !== UserStatus.Invited)
        throw new ApiException(HttpStatus.CONFLICT, ErrorCode.NotInvited);
      if (await hasHistory(scope, user, db))
        throw new ApiException(HttpStatus.CONFLICT, ErrorCode.UserHasHistory);
      // Invitations and reset links go with the user (ON DELETE CASCADE)
      await deleteUser(db, scope, user.id);
      await this.audit.record(
        {
          tenantId: scope.tenantId,
          userId: actor.id,
          action: AuditAction.Delete,
          entity: 'user',
          entityId: user.id,
          // USER-14: the record is gone, so the audit keeps who it was
          meta: {
            email: user.email,
            roles: user.roles,
            reason: 'invite_withdrawn',
          },
        },
        db,
      );
    });
  }
}
