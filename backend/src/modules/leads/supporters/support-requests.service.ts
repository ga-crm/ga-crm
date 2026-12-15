import { Injectable } from '@nestjs/common';
import type { EntityManager } from 'typeorm';
import { forbidden, notFound } from '../../../common/errors.js';
import type { Actor, Scope } from '../../../common/rbac.js';
import { TenantDb } from '../../../core/tenancy/tenant-db.js';
import {
  approveSupportRequests,
  assignsOutright,
  requestAssignment,
  waitingLeaveRequest,
  waitingSupportRequest,
} from '../../assignments/assignments.api.js';
import { AuditAction, AuditService } from '../../audit/audit.api.js';
import { NotificationsService } from '../../notifications/notifications.api.js';
import { LeadAccess } from '../shared/lead.access.js';
import type { Lead } from '../shared/lead.entities.js';
import { supporting } from './lead-supporters.queries.js';

/**
 * Decided 29/11/2026: whoever works a lead asks the GA director and Admin for a supporter, and a
 * supporter asks the director to leave. Both wait on "Duyệt yêu cầu" as assignment requests.
 */
@Injectable()
export class SupportRequestsService {
  constructor(
    private readonly tenantDb: TenantDb,
    private readonly leadAccess: LeadAccess,
    private readonly notifications: NotificationsService,
    private readonly audit: AuditService,
  ) {}

  /** Decided 29/11/2026: the GA director leaves a lead at once; any other supporter asks. */
  leavesAtOnce(actor: Actor): boolean {
    return assignsOutright(actor);
  }

  /** The request for a supporter on this lead that still waits, if any. */
  async waitingSupport(
    scope: Scope,
    actor: Actor,
    leadId: string,
    db: EntityManager,
  ): Promise<{ id: string; mine: boolean } | null> {
    const [row] = await waitingSupportRequest(db, scope, leadId);
    return row ? { id: row.id, mine: row.requestedBy === actor.id } : null;
  }

  /** The supporter's request to leave this lead that still waits for the director, if any. */
  async waitingLeave(
    scope: Scope,
    userId: string,
    leadId: string,
    db: EntityManager,
  ): Promise<string | null> {
    const [row] = await waitingLeaveRequest(db, scope, userId, leadId);
    return row?.id ?? null;
  }

  /**
   * Decided 29/11/2026: whoever works the lead asks the GA director and Admin for a supporter, with
   * what they need. A request already waiting for the lead is returned instead of a second one.
   */
  async requestSupport(
    actor: Actor,
    id: string,
    reason?: string,
  ): Promise<{ requestId: string }> {
    const scope = this.leadAccess.scopeOf(actor);
    return this.tenantDb.run(scope, async (db) => {
      const lead = await this.leadAccess.requireVisible(actor, id, db);
      const line = await this.leadAccess.lineOf(actor, db);
      if (!this.leadAccess.canWork(actor, lead, line)) throw forbidden();
      const waiting = await this.waitingSupport(scope, actor, lead.id, db);
      if (waiting) return { requestId: waiting.id };
      const requestId = await requestAssignment(
        db,
        scope,
        actor,
        'SUPPORT',
        [lead.id],
        null,
        this.notifications,
        reason?.trim() || null,
      );
      await this.audit.record(
        {
          tenantId: scope.tenantId,
          userId: actor.id,
          action: AuditAction.Create,
          entity: 'assignment_request',
          entityId: requestId,
          meta: { kind: 'SUPPORT', leadId: lead.id },
        },
        db,
      );
      return { requestId };
    });
  }

  /**
   * Decided 29/11/2026: a supporter who wants to leave asks the GA director (a LEAVE_SUPPORT
   * request) and keeps supporting until they approve; asking twice returns the request already
   * waiting.
   */
  async askToLeave(
    scope: Scope,
    actor: Actor,
    lead: Lead,
    db: EntityManager,
  ): Promise<{ requested: true; requestId: string }> {
    const [isSupporter] = await supporting(db, scope, lead.id, actor.id);
    if (!isSupporter) throw notFound();
    const waiting = await this.waitingLeave(scope, actor.id, lead.id, db);
    if (waiting) return { requested: true, requestId: waiting };
    const requestId = await requestAssignment(
      db,
      scope,
      actor,
      'LEAVE_SUPPORT',
      [lead.id],
      null,
      this.notifications,
    );
    await this.audit.record(
      {
        tenantId: scope.tenantId,
        userId: actor.id,
        action: AuditAction.Create,
        entity: 'assignment_request',
        entityId: requestId,
        meta: { kind: 'LEAVE_SUPPORT', leadId: lead.id },
      },
      db,
    );
    return { requested: true, requestId };
  }

  /** Decided 29/11/2026: a supporter added answers the lead's requests for one. */
  async answerSupportRequests(
    scope: Scope,
    actor: Actor,
    lead: Lead,
    supporterId: string,
    db: EntityManager,
  ): Promise<void> {
    const answered = await approveSupportRequests(db, scope, lead.id, actor.id);
    for (const request of answered) {
      await this.audit.record(
        {
          tenantId: scope.tenantId,
          userId: actor.id,
          action: AuditAction.Update,
          entity: 'assignment_request',
          entityId: request.id,
          meta: {
            status: 'APPROVED',
            kind: 'SUPPORT',
            count: 1,
            userId: supporterId,
          },
        },
        db,
      );
      if (request.requestedBy !== actor.id)
        await this.notifications.notifyLater(
          scope,
          [request.requestedBy],
          {
            type: 'ASSIGN_DECIDED',
            data: {
              requestId: request.id,
              status: 'APPROVED',
              count: 1,
              kind: 'SUPPORT',
              leadId: lead.id,
            },
            link: `/leads/${lead.id}?tab=support`,
          },
          db,
        );
    }
  }
}
