import { Injectable } from '@nestjs/common';
import { mapDuplicateKey } from '../../../common/errors.js';
import { Role } from '../../../common/rbac.js';
import type { Actor, Scope } from '../../../common/rbac.js';
import { PlatformDb } from '../../../core/tenancy/platform-db.js';
import {
  UserDirectoryService,
  UserInvitationsService,
  tenantUserStats,
  toUserDto,
} from '../../users/users.api.js';
import type { ListUsersQueryDto } from '../../users/users.api.js';
import {
  NO_LIMITS,
  TenantRegistryService,
  limitsOf,
} from '../../tenants/tenants.api.js';
import { MfaService } from '../../auth/auth.api.js';
import { AuditAction, AuditService } from '../../audit/audit.api.js';
import { UserAgentService } from '../../agents/agents.api.js';
import type {
  CreateTenantDto,
  ListTenantsQueryDto,
  UpdateTenantDto,
} from './ga-management.dto.js';
import { afterCommit } from '../../../core/persistence/after-commit.js';
import { RealtimeService } from '../../realtime/realtime.api.js';

/** TENANT-2..TENANT-4, TEN-6: the Platform Admin's console of GAs. */
@Injectable()
export class GaManagementService {
  constructor(
    private readonly platformDb: PlatformDb,
    private readonly tenants: TenantRegistryService,
    private readonly userDirectory: UserDirectoryService,
    private readonly userInvitations: UserInvitationsService,
    private readonly audit: AuditService,
    private readonly agents: UserAgentService,
    private readonly mfa: MfaService,
    private readonly realtime: RealtimeService,
  ) {}

  /** TENANT-4 */
  async listTenants(query: ListTenantsQueryDto) {
    const { items, total } = await this.tenants.list(query);
    const stats = await this.platformDb.run('platform-console', (db) =>
      tenantUserStats(
        db,
        items.map((tenant) => tenant.id),
      ),
    );
    const byTenant = new Map(stats.map((stat) => [stat.tenant_id, stat]));
    return {
      items: items.map((tenant) => ({
        id: tenant.id,
        gaCode: tenant.gaCode,
        name: tenant.name,
        status: tenant.status,
        plan: tenant.plan,
        limits: limitsOf(tenant),
        users: byTenant.get(tenant.id)?.users ?? 0,
        // Section 17.3: counted from AI messages once assistants answer (slice 7b)
        aiTokensThisMonth: 0,
        lastActivityAt: byTenant.get(tenant.id)?.last_activity_at ?? null,
      })),
      page: query.page,
      pageSize: query.pageSize,
      total,
    };
  }

  /** TENANT-2: the tenant and its first GA_HEAD (INVITED) are created together. */
  async createTenant(actor: Actor, dto: CreateTenantDto) {
    try {
      return await this.platformDb.run('platform-console', async (db) => {
        const tenant = await this.tenants.create(
          { gaCode: dto.gaCode, name: dto.name },
          db,
        );
        const scope: Scope = { tenantId: tenant.id };
        const { user, inviteUrl } = await this.userInvitations.createInvited(
          scope,
          actor.id,
          { ...dto.head, roles: [Role.GAD] },
          db,
        );
        // Decided 29/11/2026: a director with an agent code heads the GA's agent tree from the start
        await this.agents.addForUser(
          scope,
          actor,
          {
            agentCode: dto.head.agentCode ?? null,
            name: dto.head.name,
            roles: [Role.GAD],
          },
          db,
        );
        await this.audit.record(
          {
            tenantId: null,
            userId: actor.id,
            action: AuditAction.Create,
            entity: 'tenant',
            entityId: tenant.id,
            meta: { gaCode: tenant.gaCode },
          },
          db,
        );
        return {
          tenant: {
            id: tenant.id,
            gaCode: tenant.gaCode,
            name: tenant.name,
            status: tenant.status,
            plan: tenant.plan,
          },
          head: toUserDto(user),
          inviteUrl,
        };
      });
    } catch (error) {
      return mapDuplicateKey(error);
    }
  }

  /** TENANT-3: a suspended tenant's users get 401 on their next request; the data stays. */
  async updateTenant(
    actor: Actor,
    id: string,
    dto: UpdateTenantDto,
  ): Promise<void> {
    await this.platformDb.run('platform-console', async (db) => {
      const current = await this.tenants.getForPlatform(id, db);
      const limits = dto.limits
        ? {
            ...NO_LIMITS,
            ...limitsOf(current),
            ...Object.fromEntries(
              Object.entries(dto.limits).filter(
                ([, value]) => value !== undefined,
              ),
            ),
          }
        : undefined;
      await this.tenants.update(
        id,
        {
          ...(dto.name !== undefined && { name: dto.name }),
          ...(dto.status !== undefined && { status: dto.status }),
          ...(dto.plan !== undefined && { plan: dto.plan }),
          ...(limits && { limits }),
        },
        db,
      );
      // TENANT-3: a suspended GA's sockets end now
      if (dto.status !== undefined)
        afterCommit(db, () => this.realtime.recheckTenant(id));
      await this.audit.record(
        {
          tenantId: null,
          userId: actor.id,
          action: AuditAction.Update,
          entity: 'tenant',
          entityId: id,
          meta: {
            ...(dto.name !== undefined && { name: dto.name }),
            ...(dto.status !== undefined && { status: dto.status }),
            ...(dto.plan !== undefined && { plan: dto.plan }),
            ...(limits && { limits }),
          },
        },
        db,
      );
    });
  }

  async listTenantUsers(actor: Actor, id: string, query: ListUsersQueryDto) {
    const { items, total } = await this.userDirectory.list(
      await this.crossTenantScope(actor, id),
      query,
    );
    return {
      items: items.map(toUserDto),
      page: query.page,
      pageSize: query.pageSize,
      total,
    };
  }

  async resendInvite(
    actor: Actor,
    id: string,
    userId: string,
  ): Promise<string> {
    return this.userInvitations.resendInvite(
      await this.crossTenantScope(actor, id),
      null,
      userId,
    );
  }

  /** USER-16: a GA user (often the only GA_HEAD) lost their phone; audited as a cross-tenant act. */
  async resetMfa(actor: Actor, id: string, userId: string): Promise<void> {
    await this.mfa.reset(await this.crossTenantScope(actor, id), actor, userId);
  }

  /** TEN-6: the only way a Platform Admin reaches tenant data; always audited first. */
  private async crossTenantScope(
    actor: Actor,
    tenantId: string,
  ): Promise<Scope> {
    await this.platformDb.run('platform-console', async (db) => {
      await this.tenants.getForPlatform(tenantId, db);
      await this.audit.record(
        {
          tenantId,
          userId: actor.id,
          action: AuditAction.CrossTenantRead,
          entity: 'tenant',
          entityId: tenantId,
        },
        db,
      );
    });
    return { tenantId };
  }
}
