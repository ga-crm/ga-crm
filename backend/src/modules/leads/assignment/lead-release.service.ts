import { Injectable } from '@nestjs/common';
import type { EntityManager } from 'typeorm';
import type { Actor, Scope } from '../../../common/rbac.js';
import { TenantDb } from '../../../core/tenancy/tenant-db.js';
import { AgentsService } from '../../agents/agents.api.js';
import { AuditAction, AuditService } from '../../audit/audit.api.js';
import { TenantSettingsService } from '../../tenants/tenants.api.js';
import type { Lead, LeadReleaseReason } from '../shared/lead.entities.js';
import { insertHistory, updateLead } from '../shared/lead.queries.js';
import { LeadReassignService } from '../shared/lead-reassign.service.js';
import { idleLeads } from './lead-assignment.queries.js';
import { TaskStoreService } from '../activity/task-store.service.js';

/**
 * Decided 27/11/2026: leads going back to the GA's pool, and the self-sourced leads that may not
 * move at all (AGT-7 + LEAD-9).
 */
@Injectable()
export class LeadReleaseService {
  constructor(
    private readonly tenantDb: TenantDb,
    private readonly agents: AgentsService,
    private readonly audit: AuditService,
    private readonly tenantSettings: TenantSettingsService,
    private readonly hooks: LeadReassignService,
    private readonly taskStore: TaskStoreService,
  ) {}

  /**
   * Decided 27/11/2026: leads their agent dropped or left without care go back to the GA's pool,
   * where the GA director and Admin see them and give them to someone else. The agent's open tasks
   * on them are cancelled. A self-sourced lead whose creator still works here stays (LEAD-9).
   * `actor` is null for the daily round. Returns the leads that went back.
   */
  async release(
    scope: Scope,
    leads: Lead[],
    reason: LeadReleaseReason,
    actor: Actor | null,
    now: Date,
    db: EntityManager,
  ): Promise<string[]> {
    const locked = await this.lockedOwnLeads(scope, leads, db);
    const going = leads.filter(
      (lead) => lead.assignedAgentCode && !locked.has(lead.id),
    );
    if (going.length === 0) return [];
    const ids = going.map((lead) => lead.id);
    for (const lead of going)
      await updateLead(
        db,
        { id: lead.id, tenantId: scope.tenantId },
        {
          updatedAt: now,
          assignedAgentCode: null,
          assignedBy: null,
          assignedAt: null,
          assigneeSeenAt: null,
          assigneeViewedAt: null,
          releasedAt: now,
          releasedFrom: lead.assignedAgentCode,
          releaseReason: reason,
        },
      );
    await this.hooks.reassigned(scope, ids, now, db);
    await this.taskStore.get().cancelOpenTasks(db, scope.tenantId, ids);
    await insertHistory(
      db,
      going.flatMap((lead) => [
        {
          tenantId: scope.tenantId,
          leadId: lead.id,
          field: 'assignee',
          oldValue: lead.assignedAgentCode,
          newValue: null,
          changedBy: actor?.id ?? null,
          changedAt: now,
        },
        {
          tenantId: scope.tenantId,
          leadId: lead.id,
          field: 'released',
          oldValue: null,
          newValue: reason,
          changedBy: actor?.id ?? null,
          changedAt: now,
        },
      ]),
    );
    for (const lead of going)
      await this.audit.record(
        {
          tenantId: scope.tenantId,
          userId: actor?.id,
          action: AuditAction.Assign,
          entity: 'lead',
          entityId: lead.id,
          meta: { from: lead.assignedAgentCode, to: null, released: reason },
        },
        db,
      );
    return ids;
  }

  /**
   * Decided 27/11/2026: the daily round. An assigned lead still open (no care status, or "Đang
   * chăm sóc") with no contact for the GA's number of days (since its last contact, or since it
   * was assigned when nobody called yet) goes back to the pool.
   */
  async releaseIdle(scope: Scope, now: Date): Promise<string[]> {
    const { abandonDays } = await this.tenantSettings.leadRules(scope);
    const before = new Date(now.getTime() - abandonDays * 86_400_000);
    return this.tenantDb.run(scope, async (db) => {
      const idle = await idleLeads(db, scope, before);
      return this.release(scope, idle, 'IDLE', null, now, db);
    });
  }

  /** AGT-7 + LEAD-9: self-sourced leads whose creator still works here cannot move. */
  async lockedOwnLeads(
    scope: Scope,
    leads: Pick<Lead, 'id' | 'origin' | 'createdBy'>[],
    db?: EntityManager,
  ): Promise<Set<string>> {
    const own = leads.filter(
      (lead) => lead.origin === 'FC_OWN' && lead.createdBy,
    );
    if (own.length === 0) return new Set();
    const working = await this.agents.workingUsers(
      scope,
      own.map((lead) => lead.createdBy!),
      db,
    );
    return new Set(
      own.filter((lead) => working.has(lead.createdBy!)).map((lead) => lead.id),
    );
  }
}
