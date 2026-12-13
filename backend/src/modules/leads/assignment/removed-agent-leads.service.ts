import { Injectable } from '@nestjs/common';
import type { OnModuleInit } from '@nestjs/common';
import { AgentRemovalStepsService } from '../../agents/agents.api.js';
import type { AgentRemoval } from '../../agents/agents.api.js';
import { AuditAction, AuditService } from '../../audit/audit.api.js';
import { NotificationsService } from '../../notifications/notifications.api.js';
import { insertHistory } from '../shared/lead.queries.js';
import { LeadReassignService } from '../shared/lead-reassign.service.js';
import { leadsOfAgent, updateLeads } from './lead-assignment.queries.js';
import { assignedNotice } from './lead-assignment.rules.js';

/**
 * Decided 09/12/2026 (owner): when an agent is removed from the tree, their leads go to the GA
 * director so nothing is lost. Recorded like an assignment (LEAD-22): history and an audit event per
 * lead, the director told unless they did it. Their open tasks follow in the work module's step.
 * Decided 13/12/2026 (owner): when an account's code changes, its leads follow the new code the same
 * way, but stay as they were assigned (when, by whom, seen) and nobody is told: the person is the same.
 */
@Injectable()
export class RemovedAgentLeadsService implements OnModuleInit {
  constructor(
    private readonly steps: AgentRemovalStepsService,
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService,
    private readonly hooks: LeadReassignService,
  ) {}

  onModuleInit(): void {
    this.steps.register({
      order: 10,
      count: async (db, scope, code) => ({
        leads: (await leadsOfAgent(db, scope, code)).length,
      }),
      move: (removal) => this.move(removal),
    });
  }

  private async move({
    scope,
    actor,
    code,
    toCode,
    reason,
    now,
    db,
  }: AgentRemoval): Promise<Record<string, number>> {
    const ids = (await leadsOfAgent(db, scope, code, true)).map(
      (lead) => lead.id,
    );
    if (ids.length === 0) return { leads: 0 };
    const recoded = reason === 'code_changed';
    await updateLeads(
      db,
      scope,
      ids,
      recoded
        ? { updatedAt: now, assignedAgentCode: toCode }
        : {
            updatedAt: now,
            assignedAgentCode: toCode,
            assignedBy: actor.id,
            assignedAt: now,
            assigneeSeenAt: null,
            assigneeViewedAt: null,
          },
    );
    // CUS-4 + LEAD-32: clients linked to these leads follow their new agent
    await this.hooks.reassigned(scope, ids, now, db);
    await insertHistory(
      db,
      ids.map((leadId) => ({
        tenantId: scope.tenantId,
        leadId,
        field: 'assignee',
        oldValue: code,
        newValue: toCode,
        changedBy: actor.id,
        changedAt: now,
      })),
    );
    for (const leadId of ids)
      await this.audit.record(
        {
          tenantId: scope.tenantId,
          userId: actor.id,
          action: AuditAction.Assign,
          entity: 'lead',
          entityId: leadId,
          meta: { from: code, to: toCode, reason },
        },
        db,
      );
    // NTF-2: the GA director hears about the leads they now hold, unless they removed the agent
    if (!recoded)
      await this.notifications.notifyAgentLater(
        scope,
        toCode,
        assignedNotice(ids),
        { except: actor.id, db },
      );
    return { leads: ids.length };
  }
}
