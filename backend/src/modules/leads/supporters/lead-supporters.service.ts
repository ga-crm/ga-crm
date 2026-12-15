import { HttpStatus, Injectable } from '@nestjs/common';
import type { OnModuleInit } from '@nestjs/common';
import type { EntityManager } from 'typeorm';
import {
  ApiException,
  ErrorCode,
  forbidden,
  notFound,
} from '../../../common/errors.js';
import { isId } from '../../../common/pagination.js';
import type { Actor, Scope } from '../../../common/rbac.js';
import { TenantDb } from '../../../core/tenancy/tenant-db.js';
import { AssignmentAppliersService } from '../../assignments/assignments.api.js';
import { AuditAction, AuditService } from '../../audit/audit.api.js';
import { NotificationsService } from '../../notifications/notifications.api.js';
import { LeadAccess } from '../shared/lead.access.js';
import type { Lead } from '../shared/lead.entities.js';
import { insertHistory } from '../shared/lead.queries.js';
import {
  deleteSupporter,
  findLeads,
  insertSupporter,
  supporterRows,
} from './lead-supporters.queries.js';
import { SupportRequestsService } from './support-requests.service.js';

/** How many people the picker offers at once. */
const CANDIDATES = 10;

/**
 * Decided 26/11/2026: "Người hỗ trợ", users asked to help with a lead besides its assignee. A
 * supporter (a mentor, say) works on the lead beside its assignee, who stays: they see it through
 * LEAD-6, write notes, share its tasks and comment (CMT-1). They cannot work it in the sense of
 * LEAD-7 (its fields, status and contact record stay with the assignee), so the API masks its
 * phone everywhere (PDP-3).
 * Whoever works the lead, or a line manager of its line, adds and removes supporters; a supporter
 * may leave. Each change is audited and written to the lead's history.
 */
@Injectable()
export class LeadSupportersService implements OnModuleInit {
  constructor(
    private readonly tenantDb: TenantDb,
    private readonly leadAccess: LeadAccess,
    private readonly requests: SupportRequestsService,
    private readonly notifications: NotificationsService,
    private readonly audit: AuditService,
    private readonly appliers: AssignmentAppliersService,
  ) {}

  /** Approved requests for a supporter, or to stop supporting, are applied here (section 6.2). */
  onModuleInit(): void {
    this.appliers.onSupporterPicked((actor, leadId, userId) =>
      this.add(actor, leadId, userId),
    );
    this.appliers.onLeaveApproved((director, leadId, supporterId, db) =>
      this.leaveApproved(director, leadId, supporterId, db),
    );
  }

  /** For the lead page: its supporters, whether the viewer is one, and whether they may change them. */
  async forLead(actor: Actor, id: string) {
    const scope = this.leadAccess.scopeOf(actor);
    return this.tenantDb.run(scope, async (db) => {
      const lead = await this.leadAccess.requireVisible(actor, id, db);
      const supporters = await supporterRows(db, scope, lead.id);
      return {
        supporters,
        supporting: supporters.some((item) => item.userId === actor.id),
        canSupport: await this.leadAccess.managesSupport(actor, lead, db),
        leaveRequestId: await this.requests.waitingLeave(
          scope,
          actor.id,
          lead.id,
          db,
        ),
        // Decided 29/11/2026: whoever works the lead asks for a supporter
        canRequestSupport:
          this.leadAccess.canWork(
            actor,
            lead,
            await this.leadAccess.lineOf(actor, db),
          ) && !(await this.leadAccess.managesSupport(actor, lead, db)),
        supportRequest: await this.requests.waitingSupport(
          scope,
          actor,
          lead.id,
          db,
        ),
      };
    });
  }

  private async manageable(
    actor: Actor,
    id: string,
    db: EntityManager,
  ): Promise<Lead> {
    const lead = await this.leadAccess.requireVisible(actor, id, db);
    if (!(await this.leadAccess.managesSupport(actor, lead, db)))
      throw forbidden();
    return lead;
  }

  /** Active users of the GA who could support the lead: not its assignee, not already supporting. */
  async candidates(actor: Actor, id: string, q?: string) {
    const scope = this.leadAccess.scopeOf(actor);
    return this.tenantDb.run(scope, async (db) => {
      const lead = await this.manageable(actor, id, db);
      const taken = new Set(
        (await supporterRows(db, scope, lead.id)).map((item) => item.userId),
      );
      const people = await this.notifications.activeActors(
        scope,
        { q, limit: 50 },
        db,
      );
      return {
        items: people
          .filter(
            (person) =>
              !taken.has(person.id) &&
              !(
                person.agentCode && person.agentCode === lead.assignedAgentCode
              ),
          )
          .slice(0, CANDIDATES)
          .map((person) => ({
            id: person.id,
            name: person.name,
            agentCode: person.agentCode ?? null,
          })),
      };
    });
  }

  /**
   * A supporter joins or leaves beside the assignee, so the history says "added" or "removed" with
   * the name, never an old value replaced by a new one.
   */
  private async history(
    lead: Lead,
    actor: Actor,
    field: 'supporterAdded' | 'supporterRemoved',
    name: string,
    db: EntityManager,
  ) {
    await insertHistory(db, {
      tenantId: lead.tenantId,
      leadId: lead.id,
      field,
      oldValue: null,
      newValue: name,
      changedBy: actor.id,
      changedAt: new Date(),
    });
  }

  async add(actor: Actor, id: string, userId: string): Promise<void> {
    const scope = this.leadAccess.scopeOf(actor);
    await this.tenantDb.run(scope, async (db) => {
      const lead = await this.manageable(actor, id, db);
      const [person] = await this.notifications.activeActors(
        scope,
        { ids: [userId] },
        db,
      );
      // An unknown or disabled user, or the assignee, who already works the lead
      if (
        !person ||
        (person.agentCode && person.agentCode === lead.assignedAgentCode)
      )
        throw new ApiException(HttpStatus.BAD_REQUEST, ErrorCode.InvalidInput, {
          issues: [{ path: 'userId', message: 'not_supporter' }],
        });
      const added = await insertSupporter(
        db,
        scope,
        lead.id,
        person.id,
        actor.id,
      );
      // Adding someone twice changes nothing
      if (added.length === 0) return;
      await this.history(lead, actor, 'supporterAdded', person.name, db);
      await this.audit.record(
        {
          tenantId: scope.tenantId,
          userId: actor.id,
          action: AuditAction.Create,
          entity: 'lead_supporter',
          entityId: lead.id,
          meta: { userId: person.id },
        },
        db,
      );
      // Decided 29/11/2026: a supporter added answers the lead's requests for one
      await this.requests.answerSupportRequests(
        scope,
        actor,
        lead,
        person.id,
        db,
      );
      if (person.id !== actor.id)
        await this.notifications.notifyLater(
          scope,
          [person.id],
          {
            type: 'LEAD_SUPPORT',
            data: { leadId: lead.id },
            link: `/leads/${lead.id}`,
          },
          db,
        );
    });
  }

  /**
   * Whoever manages the lead's supporters removes one. Decided 29/11/2026: a supporter who wants
   * to leave asks the GA director (a LEAVE_SUPPORT request on "Duyệt yêu cầu") and keeps
   * supporting until they approve; asking twice returns the request already waiting. The
   * director leaves at once.
   */
  async remove(
    actor: Actor,
    id: string,
    userId: string,
  ): Promise<{ requested: boolean; requestId: string | null }> {
    const scope = this.leadAccess.scopeOf(actor);
    if (!isId(userId)) throw notFound();
    return this.tenantDb.run(scope, async (db) => {
      const leaving = userId === actor.id;
      const lead = leaving
        ? await this.leadAccess.requireVisible(actor, id, db)
        : await this.manageable(actor, id, db);
      if (leaving && !this.requests.leavesAtOnce(actor))
        return this.requests.askToLeave(scope, actor, lead, db);
      await this.drop(scope, actor, lead, userId, db);
      return { requested: false, requestId: null };
    });
  }

  /**
   * Decided 29/11/2026: the director approved a supporter's request to leave. Applied as the
   * director's change (history, audit); a supporter already gone changes nothing.
   */
  async leaveApproved(
    director: Actor,
    leadId: string,
    userId: string,
    db: EntityManager,
  ): Promise<void> {
    const scope = this.leadAccess.scopeOf(director);
    const [lead] = await findLeads(db, scope, leadId);
    if (!lead) return;
    await this.drop(scope, director, lead, userId, db, true);
  }

  private async drop(
    scope: Scope,
    actor: Actor,
    lead: Lead,
    userId: string,
    db: EntityManager,
    quiet = false,
  ): Promise<void> {
    {
      const removed = await deleteSupporter(db, scope, lead.id, userId);
      if (removed.length === 0) {
        if (quiet) return;
        throw notFound();
      }
      await this.history(lead, actor, 'supporterRemoved', removed[0].name, db);
      await this.audit.record(
        {
          tenantId: scope.tenantId,
          userId: actor.id,
          action: AuditAction.Delete,
          entity: 'lead_supporter',
          entityId: lead.id,
          meta: { userId },
        },
        db,
      );
    }
  }
}
