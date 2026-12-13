import { Injectable } from '@nestjs/common';
import type { EntityManager } from 'typeorm';
import { forbidden, mapDuplicateKey } from '../../../common/errors.js';
import { Role } from '../../../common/rbac.js';
import type { Actor, Scope } from '../../../common/rbac.js';
import { TenantDb } from '../../../core/tenancy/tenant-db.js';
import {
  AgentRemovalStepsService,
  UserAgentService,
} from '../../agents/agents.api.js';
import { AuditAction, AuditService } from '../../audit/audit.api.js';
import { TenantSettingsService } from '../../tenants/tenants.api.js';
import { AccountLinksService } from '../shared/account-links.service.js';
import {
  assertAgentCode,
  assertAnotherActiveHead,
  assertCanManageHead,
  assertNoNewDirector,
  userOr404,
} from '../shared/user.access.js';
import { UserStatus } from '../shared/user.entities.js';
import type { User } from '../shared/user.entities.js';
import { updateUser } from '../shared/user.queries.js';
import type {
  CodeChangeCountsDto,
  CodeChangeImpactDto,
  UpdateUserDto,
} from './user-profile.dto.js';

/** What an edit changes, worked out before anything is written. */
interface ProfileChange {
  roles: Role[];
  agentCode: string | null | undefined;
  rolesChanged: boolean;
  emailChanged: boolean;
  accessChanged: boolean;
}

/** The five counts of a code change, zero where no step reported one. */
function countsOf(counts: Record<string, number>): CodeChangeCountsDto {
  return {
    leads: counts.leads ?? 0,
    clients: counts.clients ?? 0,
    policies: counts.policies ?? 0,
    tasks: counts.tasks ?? 0,
    requests: counts.requests ?? 0,
  };
}

/** USER-6, ROLE-2 to ROLE-5: name, email, roles and agent code of an account. */
@Injectable()
export class UserProfileService {
  constructor(
    private readonly tenantDb: TenantDb,
    private readonly tenantSettings: TenantSettingsService,
    private readonly audit: AuditService,
    private readonly agents: UserAgentService,
    private readonly links: AccountLinksService,
    private readonly handOver: AgentRemovalStepsService,
  ) {}

  /**
   * Decided 13/12/2026 (owner): what sits under the account's code and would follow it to a new
   * code, for the confirmation before the change.
   */
  async codeChangeImpact(
    scope: Scope,
    id: string,
  ): Promise<CodeChangeImpactDto> {
    return this.tenantDb.run(scope, async (db) => {
      const user = await userOr404(db, scope, id);
      const counts = user.agentCode
        ? await this.handOver.codeChangeCounts(db, scope, user.agentCode)
        : {};
      return { agentCode: user.agentCode ?? null, counts: countsOf(counts) };
    });
  }

  async update(
    scope: Scope,
    actor: Actor,
    id: string,
    dto: UpdateUserDto,
  ): Promise<{
    user: User;
    addedToTree: boolean;
    moved?: CodeChangeCountsDto;
  }> {
    try {
      return await this.tenantDb.run(scope, async (db) => {
        // ROLE-5: serialises concurrent changes that could remove the last GA_HEAD
        await this.tenantSettings.lockHeads(scope, db);
        const user = await userOr404(db, scope, id);
        assertCanManageHead(actor, user.roles, dto.roles);
        assertNoNewDirector(dto.roles, user.roles);
        const change = this.planChange(actor, user, dto);

        const wasActiveHead =
          user.status === UserStatus.Active && user.roles.includes(Role.GAD);
        if (wasActiveHead && !change.roles.includes(Role.GAD))
          await assertAnotherActiveHead(scope, user, db);

        const before = await this.save(scope, user, dto, change, db);
        if (user.agentCode !== (before.agentCode ?? null))
          await this.agents.assertNotRemoved(scope, user.agentCode, db);
        // Decided 13/12/2026 (owner): a changed code keeps the agent's place and team on the tree
        const from = before.agentCode;
        const recoded = !!from && !!user.agentCode && from !== user.agentCode;
        if (recoded)
          await this.agents.recodeForUser(
            scope,
            actor,
            { from, to: user.agentCode! },
            db,
          );
        // Decided 26/11/2026: an account whose code is not on the tree yet joins it on save
        const addedToTree = await this.agents.addForUser(
          scope,
          actor,
          {
            agentCode: user.agentCode,
            name: user.name,
            roles: change.roles,
            managerCode: dto.managerCode,
          },
          db,
        );
        // Decided 13/12/2026 (owner): the work under the old code follows the account to its new one
        const moved = recoded
          ? countsOf(
              await this.handOver.moveForCodeChange({
                scope,
                actor,
                code: from!,
                toCode: user.agentCode!,
                now: new Date(),
                db,
              }),
            )
          : undefined;
        await this.audit.record(
          {
            tenantId: scope.tenantId,
            userId: actor.id,
            action: change.rolesChanged
              ? AuditAction.PermissionChange
              : AuditAction.Update,
            entity: 'user',
            entityId: user.id,
            meta: {
              before,
              after: {
                name: user.name,
                email: user.email,
                roles: change.roles,
                agentCode: user.agentCode ?? undefined,
              },
              ...(moved && { moved }),
            },
          },
          db,
        );
        return { user, addedToTree, moved };
      });
    } catch (error) {
      return mapDuplicateKey(error);
    }
  }

  private planChange(
    actor: Actor,
    user: User,
    dto: UpdateUserDto,
  ): ProfileChange {
    const roles = dto.roles ?? (user.roles as Role[]);
    const agentCode =
      dto.agentCode === undefined ? user.agentCode : dto.agentCode;
    assertAgentCode(roles, agentCode);

    const rolesChanged =
      dto.roles !== undefined && dto.roles.join() !== user.roles.join();
    const emailChanged = dto.email !== undefined && dto.email !== user.email;
    const accessChanged =
      rolesChanged || (agentCode ?? null) !== (user.agentCode ?? null);
    // users.manage must not let its holder widen their own access; GA_HEAD already has it all
    if (
      user.id === actor.id &&
      accessChanged &&
      !actor.roles.includes(Role.GAD)
    )
      throw forbidden();
    return { roles, agentCode, rolesChanged, emailChanged, accessChanged };
  }

  /** Writes the edit onto `user` and the database; returns what it was before. */
  private async save(
    scope: Scope,
    user: User,
    dto: UpdateUserDto,
    change: ProfileChange,
    db: EntityManager,
  ) {
    const before = {
      name: user.name,
      email: user.email,
      roles: user.roles,
      agentCode: user.agentCode ?? undefined,
    };
    user.name = dto.name ?? user.name;
    // USER-6: the credentials belong to the user, not the address, so the password keeps working
    user.email = dto.email ?? user.email;
    user.roles = change.roles;
    user.agentCode = change.agentCode ?? null;
    await updateUser(
      db,
      { id: user.id },
      {
        name: user.name,
        email: user.email,
        roles: user.roles,
        agentCode: user.agentCode,
        // Cached sessions of this user drop (role or code changes reach every instance)
        ...(change.accessChanged && { authVersion: user.authVersion + 1 }),
      },
    );

    // ROLE-4: whoever kept a link made earlier must not inherit the account's new access.
    // A link sent to the old address dies too, since that address may have been the mistake.
    if (change.rolesChanged || change.emailChanged) {
      const links = this.links.get();
      await links.dropPasswordResets(scope, user.id, db);
      await links.dropInvitations(scope, user.id, db);
    }
    return before;
  }
}
