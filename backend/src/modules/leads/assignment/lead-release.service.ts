import { Injectable } from '@nestjs/common';
import type { EntityManager } from 'typeorm';
import type { Actor, Scope } from '../../../common/rbac.js';
import { TenantDb } from '../../../core/tenancy/tenant-db.js';
import { AgentsService } from '../../agents/agents.api.js';
import { AuditAction, AuditService } from '../../audit/audit.api.js';
import { TenantSettingsService } from '../../tenants/tenants.api.js';
import type {
  Lead,
  LeadHistory,
  LeadReleaseReason,
} from '../shared/lead.entities.js';
import { restartOf } from './lead-restart.rules.js';
import { insertHistory, updateLead } from '../shared/lead.queries.js';
import { LeadReassignService } from '../shared/lead-reassign.service.js';
import {
  heldDroppedLeads,
  idleLeads,
  updateLeads,
} from './lead-assignment.queries.js';
import { TaskStoreService } from '../activity/task-store.service.js';

/**
 * Decided 20/12/2026: a lead file writes its history at each row's time with its import id; what
 * the pool does to those leads is written the same way, so "Lịch sử phân công" reads one step.
 */
export interface FileStamp {
  importId: string;
  at: Map<string, Date>;
}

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
   * on them are cancelled. A self-sourced lead whose creator still works here stays (LEAD-9),
   * except a "Chốt xịt" one (decided 20/12/2026, owner): every dropped lead goes back, and keeps
   * the mark (`droppedAt`). `actor` is null for the daily round. Returns the leads that went back.
   */
  async release(
    scope: Scope,
    leads: Lead[],
    reason: LeadReleaseReason,
    actor: Pick<Actor, 'id'> | null,
    now: Date,
    db: EntityManager,
    file?: FileStamp,
  ): Promise<string[]> {
    if (reason === 'DROPPED' && leads.length > 0)
      await updateLeads(
        db,
        scope,
        leads.map((lead) => lead.id),
        { droppedAt: now },
      );
    const locked =
      reason === 'DROPPED'
        ? new Set<string>()
        : await this.lockedOwnLeads(scope, leads, db);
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
    const stamp = historyStamp(file, now);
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
          ...stamp(lead.id),
        },
        {
          tenantId: scope.tenantId,
          leadId: lead.id,
          field: 'released',
          oldValue: null,
          newValue: reason,
          changedBy: actor?.id ?? null,
          ...stamp(lead.id),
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

  /**
   * Decided 20/12/2026 (owner): a lead given to someone out of the pool starts its care again. One
   * marked "Chốt xịt" turns "Đang chăm sóc", a lost one back to "Đã liên hệ", written in its
   * history; `droppedAt` keeps the mark, shown on its title. With `fresh` (a lead handed to a new
   * agent by hand) every lead starts over: interest "Chưa xác định" and care "Đang chăm sóc",
   * except a lead already won. Returns the leads whose care started again.
   */
  async restart(
    scope: Scope,
    leads: Lead[],
    actor: Pick<Actor, 'id'>,
    now: Date,
    db: EntityManager,
    file?: FileStamp,
    fresh = false,
  ): Promise<string[]> {
    const stamp = historyStamp(file, now);
    const rows: Partial<LeadHistory>[] = [];
    const restarted: string[] = [];
    for (const lead of leads) {
      const plan = restartOf(lead, fresh);
      if (!plan) continue;
      if ('careStatus' in plan) restarted.push(lead.id);
      await updateLead(
        db,
        { id: lead.id, tenantId: scope.tenantId },
        {
          ...plan,
          droppedAt:
            lead.careStatus === 'DROPPED'
              ? (lead.droppedAt ?? now)
              : lead.droppedAt,
          updatedAt: now,
        },
      );
      for (const field of ['careStatus', 'interest', 'stage'] as const)
        if (plan[field] !== undefined)
          rows.push({
            tenantId: scope.tenantId,
            leadId: lead.id,
            field,
            oldValue: lead[field],
            newValue: plan[field],
            changedBy: actor.id,
            ...stamp(lead.id),
          });
    }
    if (rows.length > 0) await insertHistory(db, rows);
    return restarted;
  }

  /**
   * Decided 20/12/2026 (owner), for writes that set fields directly (a lead file): the leads marked
   * "Chốt xịt" (`dropped`) go to the pool and keep the mark, even when the same row names an agent;
   * the leads given to someone (`given`) without saying "Chốt xịt" again start their care over.
   */
  async settleGiven(
    scope: Scope,
    dropped: Set<string>,
    given: Set<string>,
    actor: Pick<Actor, 'id'>,
    now: Date,
    db: EntityManager,
    file?: FileStamp,
  ): Promise<void> {
    if (dropped.size === 0 && given.size === 0) return;
    if (dropped.size > 0)
      await updateLeads(db, scope, [...dropped], { droppedAt: now });
    const held = await heldDroppedLeads(db, scope, [...dropped, ...given]);
    await this.restart(
      scope,
      held.filter((lead) => !dropped.has(lead.id)),
      actor,
      now,
      db,
      file,
    );
    await this.release(
      scope,
      held.filter((lead) => dropped.has(lead.id)),
      'DROPPED',
      actor,
      now,
      db,
      file,
    );
  }

  /** Decided 20/12/2026 (owner): the morning round sends back every "Chốt xịt" lead still held. */
  async releaseDropped(scope: Scope, now: Date): Promise<string[]> {
    return this.tenantDb.run(scope, async (db) =>
      this.release(
        scope,
        await heldDroppedLeads(db, scope),
        'DROPPED',
        null,
        now,
        db,
      ),
    );
  }

  /**
   * AGT-7 + LEAD-9: self-sourced leads whose creator still works here cannot move. One back in the
   * pool (a "Chốt xịt", decided 20/12/2026) is the GA's to give out.
   */
  async lockedOwnLeads(
    scope: Scope,
    leads: Pick<Lead, 'id' | 'origin' | 'createdBy' | 'assignedAgentCode'>[],
    db?: EntityManager,
  ): Promise<Set<string>> {
    const own = leads.filter(
      (lead) =>
        lead.origin === 'FC_OWN' && lead.createdBy && lead.assignedAgentCode,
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

/** When and from which file a history row of the pool is written (`FileStamp`). */
const historyStamp =
  (file: FileStamp | undefined, now: Date) =>
  (leadId: string): { changedAt: Date; importId?: string } =>
    file
      ? { changedAt: file.at.get(leadId) ?? now, importId: file.importId }
      : { changedAt: now };
