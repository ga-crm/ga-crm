import { HttpStatus, Injectable } from '@nestjs/common';
import type { OnModuleInit } from '@nestjs/common';
import type { EntityManager } from 'typeorm';
import {
  ApiException,
  ErrorCode,
  forbidden,
  notFound,
} from '../../../common/errors.js';
import { Permission } from '../../../common/rbac.js';
import type { Actor, Scope } from '../../../common/rbac.js';
import { TenantDb } from '../../../core/tenancy/tenant-db.js';
import { AgentsService } from '../../agents/agents.api.js';
import {
  AssignmentAppliersService,
  assignsOutright,
  requestAssignment,
} from '../../assignments/assignments.api.js';
import { AuditAction, AuditService } from '../../audit/audit.api.js';
import { NotificationsService } from '../../notifications/notifications.api.js';
import { ClientAccess } from '../shared/client.access.js';
import type { Client } from '../shared/client.entities.js';
import { recordChanges } from '../shared/client.queries.js';
import type { Change } from '../shared/client.rules.js';
import { ClientLinksService } from '../shared/client-links.service.js';
import { requestClientNames } from '../shared/client-lookups.queries.js';
import type { AssignClientsDto } from './client-assignment.dto.js';
import { lockSeenClients, setAgentLinks } from './client-assignment.queries.js';
import { runsGa } from '../../access/access.api.js';

/** ASG-1 to ASG-7: "Phân công khách hàng". */
@Injectable()
export class ClientAssignmentService implements OnModuleInit {
  constructor(
    private readonly tenantDb: TenantDb,
    private readonly access: ClientAccess,
    private readonly agents: AgentsService,
    private readonly links: ClientLinksService,
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService,
    private readonly appliers: AssignmentAppliersService,
  ) {}

  /** An approved request for clients is assigned as the director would (section 6.2). */
  onModuleInit(): void {
    this.appliers.onAssign('CLIENT', (actor, clientIds, agentCode) =>
      this.assign(actor, { clientIds, agentCode }),
    );
    this.appliers.onNames('CLIENT', requestClientNames);
  }

  /**
   * ASG-1 to ASG-4 + ASG-7: "Phân công khách hàng". Only the MANUAL link changes (at most one per
   * client); links from policies stay, so the servicing agent of a policy never moves (ASG-3).
   */
  async assign(
    actor: Actor,
    dto: AssignClientsDto,
  ): Promise<{ assigned: number; requested: number; requestId?: string }> {
    // ASG-1: the director or Admin (04/12/2026), or someone granted clients.assign; agents never
    // assign, even their own
    if (
      !runsGa(actor) &&
      !actor.permissions.includes(Permission.ClientsAssign)
    )
      throw forbidden();
    const scope = this.access.scopeOf(actor);
    const ids = [...new Set(dto.clientIds)];
    return this.tenantDb.run(scope, async (db) => {
      // ASG-7: only clients the person sees
      const reach = await this.access.reach(actor, db);
      const clients = await lockSeenClients(db, scope, reach, ids);
      // ASG-4: every client must be of the GA (and in the person's scope)
      if (clients.length !== ids.length) throw notFound();
      const agentCode = dto.agentCode;
      if (agentCode) {
        const known = await this.agents.namesByCode(scope, [agentCode], db);
        if (
          !known.has(agentCode) ||
          (!reach.all && !reach.codes.includes(agentCode))
        )
          throw new ApiException(
            HttpStatus.BAD_REQUEST,
            ErrorCode.AgentNotFound,
          );
      }
      // Decided 27/11/2026: only the GA director assigns outright; anyone else asks them, and the
      // clients stay with their agents until the director approves
      if (!assignsOutright(actor))
        return this.requestChange(actor, scope, clients, agentCode, db);
      const now = new Date();
      const changes: Change[] = [];
      for (const client of clients) {
        const before = client.agentLinks.find(
          (link) => link.source === 'MANUAL',
        )?.agentCode;
        if (before === (agentCode ?? undefined)) continue;
        // ASG-2: a new assignment replaces the old one
        const agentLinks = [
          ...client.agentLinks.filter((link) => link.source !== 'MANUAL'),
          ...(agentCode
            ? [{ agentCode, source: 'MANUAL' as const, createdAt: now }]
            : []),
        ];
        await setAgentLinks(db, client.id, agentLinks, now);
        changes.push({
          entity: 'client',
          entityKey: client.id,
          field: 'manualAgent',
          oldValue: before,
          newValue: agentCode ?? undefined,
        });
      }
      await this.links.recomputeLinks(scope, ids, now, db);
      await recordChanges(db, scope, actor, changes, now);
      // ASG-6: one entry for the batch, with the agent and the number of clients
      await this.audit.record(
        {
          tenantId: scope.tenantId,
          userId: actor.id,
          action: AuditAction.Assign,
          entity: 'client',
          entityId: agentCode ?? undefined,
          meta: {
            agentCode,
            count: ids.length,
            changed: changes.length,
            clientIds: ids,
          },
        },
        db,
      );
      // NTF-2: the agent hears about the clients newly given to them
      if (agentCode && changes.length > 0)
        await this.notifyAgent(actor, scope, agentCode, changes, db);
      return { assigned: ids.length, requested: 0 };
    });
  }

  /** Decided 27/11/2026: the GA director is asked to approve the clients that would change hands. */
  private async requestChange(
    actor: Actor,
    scope: Scope,
    clients: readonly Client[],
    agentCode: string | null,
    db: EntityManager,
  ): Promise<{ assigned: number; requested: number; requestId?: string }> {
    const changing = clients.filter(
      (client) =>
        client.agentLinks.find((link) => link.source === 'MANUAL')
          ?.agentCode !== (agentCode ?? undefined),
    );
    if (changing.length === 0) return { assigned: 0, requested: 0 };
    const requestId = await requestAssignment(
      db,
      scope,
      actor,
      'CLIENT',
      changing.map((client) => client.id),
      agentCode ?? null,
      this.notifications,
    );
    await this.audit.record(
      {
        tenantId: scope.tenantId,
        userId: actor.id,
        action: AuditAction.Create,
        entity: 'assignment_request',
        entityId: requestId,
        meta: { kind: 'CLIENT', count: changing.length, to: agentCode },
      },
      db,
    );
    return { assigned: 0, requested: changing.length, requestId };
  }

  /** NTF-2: the agent hears about the clients newly given to them. */
  private async notifyAgent(
    actor: Actor,
    scope: Scope,
    agentCode: string,
    changes: readonly Change[],
    db: EntityManager,
  ): Promise<void> {
    await this.notifications.notifyAgentLater(
      scope,
      agentCode,
      changes.length === 1
        ? {
            type: 'CLIENT_ASSIGNED',
            data: { count: 1, clientId: changes[0].entityKey },
            link: `/clients/${changes[0].entityKey}`,
          }
        : {
            type: 'CLIENT_ASSIGNED',
            data: { count: changes.length },
            link: '/clients',
          },
      { except: actor.id, db },
    );
  }
}
