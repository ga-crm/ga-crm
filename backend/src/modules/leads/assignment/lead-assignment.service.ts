import { HttpStatus, Injectable } from '@nestjs/common';
import type { OnModuleInit } from '@nestjs/common';
import type { EntityManager } from 'typeorm';
import {
  ApiException,
  ErrorCode,
  forbidden,
  notFound,
} from '../../../common/errors.js';
import type { Actor, Scope } from '../../../common/rbac.js';
import { TenantDb } from '../../../core/tenancy/tenant-db.js';
import { AccessService } from '../../access/access.api.js';
import { AgentsService } from '../../agents/agents.api.js';
import {
  AssignmentAppliersService,
  assignsOutright,
  requestAssignment,
} from '../../assignments/assignments.api.js';
import { AuditAction, AuditService } from '../../audit/audit.api.js';
import { NotificationsService } from '../../notifications/notifications.api.js';
import { LeadAccess } from '../shared/lead.access.js';
import type { Lead } from '../shared/lead.entities.js';
import { insertHistory } from '../shared/lead.queries.js';
import { contactTaskTitle } from '../shared/lead.rules.js';
import { LeadDeadlineService } from '../shared/lead-deadline.service.js';
import { requestLeadNames } from '../shared/lead-lookups.queries.js';
import { LeadReassignService } from '../shared/lead-reassign.service.js';
import {
  lockLeads,
  openLeadCounts,
  updateLeads,
} from './lead-assignment.queries.js';
import { assignedNotice } from './lead-assignment.rules.js';
import { LeadReleaseService } from './lead-release.service.js';
import { TaskStoreService } from '../activity/task-store.service.js';

/** LEAD-21, LEAD-22, LEAD-23: giving leads to an agent, and whom they may be given to. */
@Injectable()
export class LeadAssignmentService implements OnModuleInit {
  constructor(
    private readonly tenantDb: TenantDb,
    private readonly leadAccess: LeadAccess,
    private readonly access: AccessService,
    private readonly agents: AgentsService,
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService,
    private readonly hooks: LeadReassignService,
    private readonly deadlines: LeadDeadlineService,
    private readonly releases: LeadReleaseService,
    private readonly appliers: AssignmentAppliersService,
    private readonly taskStore: TaskStoreService,
  ) {}

  /** An approved request for leads is assigned as the director would (section 6.2). */
  onModuleInit(): void {
    this.appliers.onAssign('LEAD', (actor, leadIds, agentCode) =>
      this.assign(actor, leadIds, agentCode),
    );
    this.appliers.onNames('LEAD', requestLeadNames);
  }

  /** LEAD-21, and within a line for line managers (open question 4). */
  async assign(actor: Actor, leadIds: string[], agentCode: string | null) {
    const scope = this.leadAccess.scopeOf(actor);
    const unique = [...new Set(leadIds)];
    return this.tenantDb.run(scope, async (db) => {
      const line = await this.leadAccess.assignLine(actor, db);
      // Taking a lead off everyone returns it to the GA's pool, which only lead managers handle
      if (line && !agentCode) throw forbidden();
      if (agentCode) {
        const known = await this.agents.namesByCode(scope, [agentCode], db);
        if (known.size === 0)
          throw new ApiException(
            HttpStatus.BAD_REQUEST,
            ErrorCode.AgentNotFound,
          );
        if (line && !line.includes(agentCode))
          throw new ApiException(
            HttpStatus.FORBIDDEN,
            ErrorCode.AgentOutOfLine,
          );
      }
      // Locked, so two managers assigning the same leads cannot interleave
      const found = await lockLeads(db, scope, unique);
      if (found.length !== unique.length) throw notFound();
      // LEAD-6: a lead outside the line (or in the GA's pool) is not visible, so it looks missing
      if (
        line &&
        found.some(
          (lead) =>
            !lead.assignedAgentCode || !line.includes(lead.assignedAgentCode),
        )
      )
        throw notFound();
      // Decided 27/11/2026: and nobody moves a lead they do not see
      const seen = await this.access.leadAgentCodes(actor, db);
      if (
        seen !== null &&
        found.some(
          (lead) =>
            !lead.assignedAgentCode || !seen.includes(lead.assignedAgentCode),
        )
      )
        throw notFound();

      const moving = found.filter(
        (lead) => (lead.assignedAgentCode ?? null) !== agentCode,
      );
      const locked = await this.releases.lockedOwnLeads(scope, moving, db);
      if (locked.size > 0)
        throw new ApiException(HttpStatus.CONFLICT, ErrorCode.OwnLeadLocked);
      // Decided 27/11/2026: only the GA director assigns outright; anyone else asks them, and the
      // leads stay where they are until the director approves
      if (!assignsOutright(actor)) {
        if (moving.length === 0) return { assigned: 0, requested: 0 };
        const requestId = await requestAssignment(
          db,
          scope,
          actor,
          'LEAD',
          moving.map((lead) => lead.id),
          agentCode,
          this.notifications,
        );
        await this.audit.record(
          {
            tenantId: scope.tenantId,
            userId: actor.id,
            action: AuditAction.Create,
            entity: 'assignment_request',
            entityId: requestId,
            meta: { kind: 'LEAD', count: moving.length, to: agentCode },
          },
          db,
        );
        return { assigned: 0, requested: moving.length, requestId };
      }
      await this.assignMany(moving, agentCode, actor, scope, new Date(), db);
      return { assigned: moving.length, requested: 0 };
    });
  }

  /** LEAD-22, for one lead or two hundred, in as few round trips as the rules allow. */
  async assignMany(
    leads: Lead[],
    agentCode: string | null,
    actor: Actor,
    scope: Scope,
    now: Date,
    db: EntityManager,
    options: { keepSeen?: boolean } = {},
  ): Promise<void> {
    if (leads.length === 0) return;
    const ids = leads.map((lead) => lead.id);

    await updateLeads(db, scope, ids, {
      updatedAt: now,
      assignedAgentCode: agentCode,
      assignedBy: agentCode ? actor.id : null,
      assignedAt: agentCode ? now : null,
      // Decided 27/11/2026: an assignee takes the lead out of the pool
      ...(agentCode && {
        releasedAt: null,
        releasedFrom: null,
        releaseReason: null,
      }),
      ...(!options.keepSeen && {
        assigneeSeenAt: null,
        assigneeViewedAt: null,
      }),
    });

    await this.hooks.reassigned(scope, ids, now, db);
    await insertHistory(
      db,
      leads.map((lead) => ({
        tenantId: scope.tenantId,
        leadId: lead.id,
        field: 'assignee',
        oldValue: lead.assignedAgentCode,
        newValue: agentCode,
        changedBy: actor.id,
        changedAt: now,
      })),
    );

    await this.taskStore.get().cancelAutoAssignTasks(db, scope.tenantId, ids);
    // A lead imported with a care status has already been contacted
    const needingContact = leads.filter(
      (lead) => !(lead.origin === 'IMPORT' && lead.careStatus),
    );
    if (agentCode && needingContact.length > 0) {
      const deadline = await this.deadlines.deadline(scope, db);
      await this.taskStore.get().insertTasks(
        db,
        needingContact.map((lead) => ({
          tenantId: scope.tenantId,
          leadId: lead.id,
          agentCode,
          title: contactTaskTitle(deadline.hours),
          dueAt: new Date(now.getTime() + deadline.ms),
          status: 'OPEN' as const,
          source: 'AUTO_ASSIGN' as const,
          createdBy: actor.id,
          createdAt: now,
        })),
      );
    }

    for (const lead of leads)
      await this.audit.record(
        {
          tenantId: scope.tenantId,
          userId: actor.id,
          action: AuditAction.Assign,
          entity: 'lead',
          entityId: lead.id,
          meta: { from: lead.assignedAgentCode, to: agentCode },
        },
        db,
      );

    // NTF-2: the new assignee hears about it, unless they took the lead themselves
    if (agentCode && !options.keepSeen)
      await this.notifications.notifyAgentLater(
        scope,
        agentCode,
        assignedNotice(ids),
        { except: actor.id, db },
      );
  }

  /** LEAD-23: the agents a lead may go to, with how many open leads each holds. */
  async assignees(actor: Actor, q?: string) {
    const scope = this.leadAccess.scopeOf(actor);
    const line = await this.tenantDb.run(scope, (db) =>
      this.leadAccess.assignLine(actor, db),
    );
    const agents = await this.agents.listForPicker(scope, q, line ?? undefined);
    const counts = await this.tenantDb.run(scope, (db) =>
      openLeadCounts(
        db,
        scope,
        agents.map((agent) => agent.agentCode),
      ),
    );
    const byCode = new Map(counts.map((row) => [row.code, row.open]));
    return {
      items: agents.map((agent) => ({
        agentCode: agent.agentCode,
        name: agent.name,
        openLeads: byCode.get(agent.agentCode) ?? 0,
      })),
    };
  }
}
