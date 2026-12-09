import { HttpStatus, Injectable } from '@nestjs/common';
import type { EntityManager } from 'typeorm';
import { hashPassword } from '../../../common/crypto.js';
import {
  ApiException,
  ErrorCode,
  mapDuplicateKey,
} from '../../../common/errors.js';
import { Role } from '../../../common/rbac.js';
import type { Actor, Scope } from '../../../common/rbac.js';
import { afterCommit } from '../../../core/persistence/after-commit.js';
import { PlatformDb } from '../../../core/tenancy/platform-db.js';
import { TenantDb } from '../../../core/tenancy/tenant-db.js';
import { AuditAction, AuditService } from '../../audit/audit.api.js';
import { UserAgentService } from '../../agents/agents.api.js';
import { NotificationsService } from '../../notifications/notifications.api.js';
import { RealtimeService } from '../../realtime/realtime.api.js';
import {
  PlanLimitsService,
  TenantSettingsService,
} from '../../tenants/tenants.api.js';
import { AccountLinksService } from '../shared/account-links.service.js';
import {
  assertAnotherActiveHead,
  assertCanManageHead,
  hasHistory,
  userOr404,
} from '../shared/user.access.js';
import { MFA_CLEARED } from '../shared/user.constants.js';
import { UserStatus } from '../shared/user.entities.js';
import type { User } from '../shared/user.entities.js';
import { createUser, updateUser } from '../shared/user.queries.js';
import { UserDepartureService } from './user-departure.service.js';
import {
  accountsUnderCode,
  codeHeldElsewhere,
  otherActiveHeads,
} from './user-lifecycle.queries.js';

/** USER-9, USER-10: the two ways to take an account out of use. */
type Deactivation = UserStatus.Disabled | UserStatus.Archived;

/** USER-9 to USER-15: taking an account out of use and bringing it back. */
@Injectable()
export class UserLifecycleService {
  constructor(
    private readonly tenantDb: TenantDb,
    private readonly platformDb: PlatformDb,
    private readonly tenantSettings: TenantSettingsService,
    private readonly planLimits: PlanLimitsService,
    private readonly audit: AuditService,
    private readonly realtime: RealtimeService,
    private readonly notifications: NotificationsService,
    private readonly links: AccountLinksService,
    private readonly departure: UserDepartureService,
    private readonly agents: UserAgentService,
  ) {}

  /** USER-9, USER-10, USER-12, USER-15 */
  async disable(scope: Scope, actor: Actor, id: string): Promise<void> {
    await this.deactivate(scope, actor, id, UserStatus.Disabled);
  }

  /** USER-9, USER-10, USER-12, USER-13, USER-15 */
  async archive(
    scope: Scope,
    actor: Actor,
    id: string,
    reason?: string,
  ): Promise<void> {
    await this.deactivate(scope, actor, id, UserStatus.Archived, reason);
  }

  private async deactivate(
    scope: Scope,
    actor: Actor,
    id: string,
    target: Deactivation,
    reason?: string,
  ): Promise<void> {
    try {
      await this.tenantDb.run(scope, async (db) => {
        // ROLE-5: serialises concurrent changes that could remove the last GA_HEAD
        await this.tenantSettings.lockHeads(scope, db);
        const user = await userOr404(db, scope, id);
        assertCanManageHead(actor, user.roles); // USER-12 + ROLE-4
        if (user.id === actor.id)
          throw new ApiException(
            HttpStatus.CONFLICT,
            ErrorCode.CannotDisableSelf,
          );
        // Already out of use: archiving a disabled user moves on, everything else changes nothing
        if (
          user.status === target ||
          (user.status === UserStatus.Archived &&
            target === UserStatus.Disabled)
        )
          return;
        // USER-12: a pending invite is withdrawn instead, unless the user has history (USER-14)
        if (
          user.status === UserStatus.Invited &&
          !(await hasHistory(scope, user, db))
        )
          throw new ApiException(HttpStatus.CONFLICT, ErrorCode.InvitePending);
        if (user.status === UserStatus.Active && user.roles.includes(Role.GAD))
          await assertAnotherActiveHead(scope, user, db);

        const archived = target === UserStatus.Archived;
        await updateUser(
          db,
          { id: user.id, tenantId: scope.tenantId },
          {
            status: target,
            // USER-10: the credentials go, MFA included; SSO links join this list when they exist
            passwordHash: null,
            ...MFA_CLEARED,
            authVersion: user.authVersion + 1,
            ...(archived && {
              archivedAt: new Date(),
              archivedBy: actor.id,
              archiveReason: reason ?? null,
            }),
          },
        );
        await this.wipeAccess(scope, user, db);
        // Decided 30/11/2026 (slice 7e): the assistant forgets what it learnt about someone who
        // leaves (the ai module's part of UserDepartureService).
        if (archived) await this.departure.forgetAssistant(db, scope, user.id);
        // Open question 12e: only when the person leaves now (not when a disabled account is archived)
        if (
          user.status === UserStatus.Active ||
          user.status === UserStatus.Invited
        )
          await this.tellHeadsAboutWork(scope, actor, user, db);
        // USER-10: open sockets end now, not at the next sweep
        afterCommit(db, () => this.realtime.recheckUsers([user.id]));
        await this.audit.record(
          {
            tenantId: scope.tenantId,
            userId: actor.id,
            action: archived ? AuditAction.Archive : AuditAction.Update,
            entity: 'user',
            entityId: user.id,
            meta: {
              before: { status: user.status },
              after: { status: target },
            },
          },
          db,
        );
      });
    } catch (error) {
      mapDuplicateKey(error);
    }
  }

  /**
   * Decided 09/12/2026 (owner): the accounts of an agent removed from the tree are disabled, in the
   * removal's transaction, an invite included (kept, so its history keeps a name). Their work went to
   * the GA director already, so nobody is told about it (open question 12e).
   */
  async disableUnderCode(
    scope: Scope,
    actor: Actor,
    agentCode: string,
    db: EntityManager,
  ): Promise<number> {
    const accounts = await accountsUnderCode(db, scope, agentCode, true);
    for (const { id } of accounts) {
      const user = await userOr404(db, scope, id);
      if (user.roles.includes(Role.GAD))
        await assertAnotherActiveHead(scope, user, db);
      await updateUser(
        db,
        { id: user.id, tenantId: scope.tenantId },
        {
          status: UserStatus.Disabled,
          passwordHash: null,
          ...MFA_CLEARED,
          authVersion: user.authVersion + 1,
        },
      );
      await this.wipeAccess(scope, user, db);
      afterCommit(db, () => this.realtime.recheckUsers([user.id]));
      await this.audit.record(
        {
          tenantId: scope.tenantId,
          userId: actor.id,
          action: AuditAction.Update,
          entity: 'user',
          entityId: user.id,
          meta: {
            before: { status: user.status },
            after: { status: UserStatus.Disabled },
            reason: 'agent_removed',
          },
        },
        db,
      );
    }
    return accounts.length;
  }

  /**
   * USER-11: the credentials were wiped, so the user comes back as INVITED and sets a new password
   * through a new invite. The agent code may have gone to someone else meanwhile (agent_code_taken).
   */
  async reactivate(scope: Scope, actor: Actor, id: string): Promise<string> {
    try {
      return await this.tenantDb.run(scope, async (db) => {
        const user = await userOr404(db, scope, id);
        assertCanManageHead(actor, user.roles);
        if (user.status === UserStatus.Active)
          throw new ApiException(HttpStatus.CONFLICT, ErrorCode.NotInvited);
        if (user.status === UserStatus.Invited)
          throw new ApiException(HttpStatus.CONFLICT, ErrorCode.InvitePending);
        await this.agents.assertNotRemoved(scope, user.agentCode, db);
        // Section 5.2: an archived user takes a seat again
        if (user.status === UserStatus.Archived)
          await this.planLimits.assertSeat(scope, db);

        await updateUser(
          db,
          { id: user.id, tenantId: scope.tenantId },
          {
            status: UserStatus.Invited,
            ...MFA_CLEARED,
            passwordHash: null,
            archivedAt: null,
            archivedBy: null,
            archiveReason: null,
            authVersion: user.authVersion + 1,
          },
        );
        await this.wipeAccess(scope, user, db);
        const inviteUrl = await this.links
          .get()
          .issueInvitation(scope, user.id, actor.id, db);
        await this.audit.record(
          {
            tenantId: scope.tenantId,
            userId: actor.id,
            action: AuditAction.Update,
            entity: 'user',
            entityId: user.id,
            meta: {
              before: { status: user.status },
              after: { status: UserStatus.Invited },
            },
          },
          db,
        );
        return inviteUrl;
      });
    } catch (error) {
      return mapDuplicateKey(error);
    }
  }

  /** Development seed and the first Platform Admin: an already activated account. */
  async createActive(
    tenantId: string | null,
    dto: {
      email: string;
      name: string;
      roles: Role[];
      agentCode?: string;
      password: string;
    },
  ): Promise<User> {
    const { password, ...fields } = dto;
    const passwordHash = await hashPassword(password);
    const write = (db: EntityManager) =>
      createUser(db, {
        ...fields,
        agentCode: fields.agentCode ?? null,
        tenantId,
        status: UserStatus.Active,
        passwordHash,
      });
    return tenantId
      ? this.tenantDb.run({ tenantId }, write)
      : this.platformDb.run('platform-console', write);
  }

  /**
   * Open question 12e: whether another account still holds the agent code, and if not, the open
   * leads and clients held under it (counted by leads and clients through UserDepartureService).
   */
  private async departedWork(
    db: EntityManager,
    scope: Scope,
    agentCode: string,
    userId: string,
  ): Promise<{ leads: number; clients: number; held: boolean }> {
    if (await codeHeldElsewhere(db, scope, agentCode, userId))
      return { leads: 0, clients: 0, held: true };
    const [leads, clients] = [
      await this.departure.openLeads(db, scope.tenantId, [agentCode]),
      await this.departure.ownedClients(db, scope.tenantId, [agentCode]),
    ];
    return {
      leads: leads.get(agentCode) ?? 0,
      clients: clients.get(agentCode) ?? 0,
      held: false,
    };
  }

  /**
   * Open question 12e (decided 14/11/2026): when someone leaves with open leads or clients in their
   * name, and nobody else holds their agent code, the GA heads are told, with a link to reassign them.
   */
  private async tellHeadsAboutWork(
    scope: Scope,
    actor: Actor,
    user: User,
    db: EntityManager,
  ): Promise<void> {
    if (!user.agentCode) return;
    const work = await this.departedWork(db, scope, user.agentCode, user.id);
    if (work.held || (work.leads === 0 && work.clients === 0)) return;
    // Whoever did it sees it on screen; the other heads hear about it
    const heads = await otherActiveHeads(db, scope, actor.id);
    await this.notifications.notifyLater(
      scope,
      heads.map((head) => head.id),
      {
        type: 'DEPARTED_WORK',
        data: { userId: user.id, leads: work.leads, clients: work.clients },
        link:
          work.leads > 0
            ? `/leads?assignee=${user.agentCode}`
            : `/clients?agents=${user.agentCode}`,
      },
      db,
    );
  }

  /** USER-10: signs the user out everywhere and kills every link made for the account. */
  private async wipeAccess(
    scope: Scope,
    user: User,
    db: EntityManager,
  ): Promise<void> {
    const links = this.links.get();
    await links.endSessions(user.id, db);
    await links.dropPasswordResets(scope, user.id, db);
    await links.dropInvitations(scope, user.id, db);
  }
}
