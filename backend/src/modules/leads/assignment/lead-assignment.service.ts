import { HttpStatus, Injectable } from '@nestjs/common';
import type { OnModuleInit } from '@nestjs/common';
import type { EntityManager } from 'typeorm';
import {
  ApiException,
  ErrorCode,
  forbidden,
  notFound,
} from '../../../common/errors.js';
import { Role } from '../../../common/rbac.js';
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
import { activeUserIdsWithRoles } from '../../users/users.api.js';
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
  uploaderHandbackLeads,
} from './lead-assignment.queries.js';
import { assignedNotice } from './lead-assignment.rules.js';
import { LeadReleaseService } from './lead-release.service.js';
import { TaskStoreService } from '../activity/task-store.service.js';

/** No user excluded from a lookup that takes one to leave out. */
const NO_USER = '00000000-0000-0000-0000-000000000000';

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
        const known = await this.agents.onTree(scope, [agentCode], db);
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
  /**
   * Decided 20/12/2026 (owner): a lead handed to another agent starts over ("Chưa xác định",
   * "Đang chăm sóc"); one given for the first time only leaves "Chốt xịt". The leads whose care
   * started again.
   */
  private async startOver(
    leads: Lead[],
    agentCode: string,
    actor: Actor,
    scope: Scope,
    now: Date,
    db: EntityManager,
  ): Promise<string[]> {
    const again = leads.filter(
      (lead) =>
        lead.assignedAgentCode !== agentCode &&
        !!(lead.assignedAgentCode || lead.releasedFrom || lead.droppedAt),
    );
    const first = leads.filter((lead) => !again.includes(lead));
    return [
      ...(await this.releases.restart(
        scope,
        again,
        actor,
        now,
        db,
        undefined,
        true,
      )),
      ...(await this.releases.restart(scope, first, actor, now, db)),
    ];
  }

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
    // Decided 13/12/2026: the open tasks follow the lead, so the old agent keeps nothing of it
    if (agentCode)
      await this.taskStore
        .get()
        .handOverOpenTasks(db, scope.tenantId, ids, agentCode);
    const restarted = agentCode
      ? await this.startOver(leads, agentCode, actor, scope, now, db)
      : [];
    // A lead imported with a care status has already been contacted, unless it starts again
    const needingContact = leads.filter(
      (lead) =>
        restarted.includes(lead.id) ||
        !(lead.origin === 'IMPORT' && lead.careStatus),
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

  /**
   * Decided 10/12/2026 (owner): the leads an agent uploads are that agent's. The leads agents imported
   * before that rule sat unassigned; this says how many would go back to each importer.
   */
  async uploaderHandbackPreview(actor: Actor) {
    const scope = this.handbackScope(actor);
    const groups = await this.tenantDb.run(scope, (db) =>
      this.handbackGroups(scope, db),
    );
    const items = [...groups.values()]
      .map(({ agentCode, name, ids }) => ({
        agentCode,
        name,
        leads: ids.length,
      }))
      .sort((a, b) => b.leads - a.leads || a.name.localeCompare(b.name));
    return { items, total: items.reduce((sum, item) => sum + item.leads, 0) };
  }

  /** Decided 10/12/2026: hands those leads back, as an ordinary assignment (LEAD-22, audited per lead). */
  async uploaderHandback(actor: Actor) {
    const scope = this.handbackScope(actor);
    return this.tenantDb.run(scope, async (db) => {
      const candidates = await uploaderHandbackLeads(db, scope);
      if (candidates.length === 0) return { assigned: 0, agents: 0 };
      // Locked first, then read again, so a manager assigning the same leads cannot interleave
      const locked = await lockLeads(
        db,
        scope,
        candidates.map((row) => row.id),
      );
      const byId = new Map(locked.map((lead) => [lead.id, lead]));
      const groups = await this.handbackGroups(scope, db, [...byId.keys()]);
      const now = new Date();
      let assigned = 0;
      for (const { agentCode, ids } of groups.values()) {
        const leads = ids.flatMap((id) => byId.get(id) ?? []);
        await this.assignMany(leads, agentCode, actor, scope, now, db);
        assigned += leads.length;
      }
      return { assigned, agents: groups.size };
    });
  }

  /** Only those who assign outright (the GA director, Admin) hand leads back. */
  private handbackScope(actor: Actor): Scope {
    if (!this.leadAccess.manages(actor) || !assignsOutright(actor))
      throw forbidden();
    return this.leadAccess.scopeOf(actor);
  }

  /**
   * The leads to hand back, by agent: not imported by someone who runs the GA (their imports were
   * meant to be handed out), and only to agents still on the tree.
   */
  private async handbackGroups(
    scope: Scope,
    db: EntityManager,
    ids?: string[],
  ) {
    const rows = await uploaderHandbackLeads(db, scope, ids);
    const runners = new Set(
      (
        await activeUserIdsWithRoles(db, scope.tenantId, NO_USER, [
          Role.GAD,
          Role.Admin,
        ])
      ).map((user) => user.id),
    );
    const kept = rows.filter((row) => !runners.has(row.importer));
    const names = await this.agents.onTree(
      scope,
      [...new Set(kept.map((row) => row.agent_code))],
      db,
    );
    const groups = new Map<
      string,
      { agentCode: string; name: string; ids: string[] }
    >();
    for (const row of kept) {
      const name = names.get(row.agent_code);
      if (name === undefined) continue;
      const group = groups.get(row.agent_code) ?? {
        agentCode: row.agent_code,
        name,
        ids: [],
      };
      group.ids.push(row.id);
      groups.set(row.agent_code, group);
    }
    return groups;
  }
}
