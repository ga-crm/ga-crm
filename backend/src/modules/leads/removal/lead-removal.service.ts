import { HttpStatus, Injectable } from '@nestjs/common';
import type { EntityManager } from 'typeorm';
import { ApiException, ErrorCode, notFound } from '../../../common/errors.js';
import { isId } from '../../../common/pagination.js';
import type { PageQueryDto } from '../../../common/pagination.js';
import type { Actor, Scope } from '../../../common/rbac.js';
import { TenantDb } from '../../../core/tenancy/tenant-db.js';
import { AuditAction, AuditService } from '../../audit/audit.api.js';
import { dropRemovedLeads } from '../../assignments/assignments.api.js';
import { LeadAccess } from '../shared/lead.access.js';
import type { Lead } from '../shared/lead.entities.js';
import { updateLead } from '../shared/lead.queries.js';
import { userNames } from '../../users/users.api.js';
import { LeadReassignService } from '../shared/lead-reassign.service.js';
import type { DeleteLeadDto } from './lead-removal.dto.js';
import {
  binPage,
  deletedLead,
  eraseLead,
  eraseMergeRow,
  phoneCount,
  purgeLeads,
  softDeleteLead,
} from './lead-removal.queries.js';
import { TaskStoreService } from '../activity/task-store.service.js';

const DAY_MS = 86_400_000;
/** LEAD-40: how long a deleted lead can come back. */
export const RESTORE_DAYS = 30;

/** LEAD-40, PDP-6: deleting, restoring and erasing leads (leads.manage). */
@Injectable()
export class LeadRemovalService {
  constructor(
    private readonly tenantDb: TenantDb,
    private readonly leadAccess: LeadAccess,
    private readonly hooks: LeadReassignService,
    private readonly audit: AuditService,
    private readonly taskStore: TaskStoreService,
  ) {}

  /** LEAD-40 + PDP-6 */
  async remove(actor: Actor, id: string, dto: DeleteLeadDto): Promise<void> {
    const scope = this.leadAccess.managerScopeOf(actor);
    const now = new Date();
    await this.tenantDb.run(scope, async (db) => {
      const lead = await this.leadAccess.requireVisible(actor, id, db);
      // The lead's open tasks stop with it; a restore reopens them
      await this.taskStore.get().suspendLeadTasks(db, scope.tenantId, lead.id);
      if (dto.mode === 'SOFT')
        await softDeleteLead(db, lead, actor.id, dto.reason, now);
      else await this.erase(lead, now, db);
      await this.hooks.reassigned(scope, [lead.id], now, db);
      // Decided 16/12/2026: pending assignment requests let the lead go, or are cancelled
      const requests = await dropRemovedLeads(
        db,
        scope.tenantId,
        [lead.id],
        actor.id,
        now,
      );
      await this.audit.record(
        {
          tenantId: scope.tenantId,
          userId: actor.id,
          action: AuditAction.Delete,
          entity: 'lead',
          entityId: lead.id,
          meta: { mode: dto.mode, reason: dto.reason, requests },
        },
        db,
      );
    });
  }

  /**
   * PDP-6: personal fields, note and comment texts are erased for good; stage, dates, source,
   * campaign and agent stay so the statistics still add up. The lead leaves every list.
   */
  private async erase(lead: Lead, now: Date, db: EntityManager): Promise<void> {
    await eraseLead(db, lead, now);
    // Task titles are written by people ("Gọi chị Lan"); the tasks were cancelled above
    await this.taskStore.get().eraseTaskTitles(db, [lead.tenantId, lead.id]);
    // A lead merged into another left its number and name on that lead's merge row
    if (lead.mergedInto) await eraseMergeRow(db, lead);
  }

  /** LEAD-40: within 30 days, unless it was merged into another lead. */
  async restore(actor: Actor, id: string): Promise<void> {
    const scope = this.leadAccess.managerScopeOf(actor);
    const now = new Date();
    await this.tenantDb.run(scope, async (db) => {
      if (!isId(id)) throw notFound();
      const lead = await deletedLead(db, scope, id);
      if (!lead) throw notFound();
      if (
        lead.mergedInto ||
        now.getTime() - lead.deletedAt!.getTime() > RESTORE_DAYS * DAY_MS
      )
        throw new ApiException(
          HttpStatus.CONFLICT,
          ErrorCode.LeadNotRestorable,
        );
      // Someone may have taken the number since
      if ((await phoneCount(db, scope, lead.deletedPhone)) > 0)
        throw new ApiException(HttpStatus.CONFLICT, ErrorCode.PhoneExists);
      await updateLead(
        db,
        { id: lead.id, tenantId: scope.tenantId },
        {
          phone: lead.deletedPhone!,
          deletedAt: null,
          deletedBy: null,
          deleteReason: null,
          deletedPhone: null,
        },
      );
      await this.taskStore
        .get()
        .reopenSuspendedTasks(db, scope.tenantId, lead.id);
      await this.hooks.reassigned(scope, [lead.id], now, db);
      await this.audit.record(
        {
          tenantId: scope.tenantId,
          userId: actor.id,
          action: AuditAction.Update,
          entity: 'lead',
          entityId: lead.id,
          meta: { restored: true },
        },
        db,
      );
    });
  }

  /** LEAD-40: the bin, newest first, for the last 30 days. */
  async deleted(actor: Actor, query: PageQueryDto) {
    const scope = this.leadAccess.managerScopeOf(actor);
    const since = new Date(Date.now() - RESTORE_DAYS * DAY_MS);
    return this.tenantDb.run(scope, async (db) => {
      const [items, total] = await binPage(
        db,
        scope,
        since,
        query.page,
        query.pageSize,
      );
      const people = await userNames(
        db,
        scope.tenantId,
        items.flatMap((item) => item.deletedBy ?? []),
      );
      const nameOf = new Map(people.map((user) => [user.id, user.name]));
      return {
        items: items.map((item) => ({
          id: item.id,
          fullName: item.fullName,
          // PDP-3 (decided 04/12/2026): the bin masks the number like the list, unless the lead is yours
          phone: item.deletedPhone
            ? this.leadAccess.phoneFor(actor, {
                assignedAgentCode: item.assignedAgentCode,
                phone: item.deletedPhone,
              })
            : null,
          assignedAgentCode: item.assignedAgentCode,
          stage: item.stage,
          deletedAt: item.deletedAt,
          deletedBy: item.deletedBy
            ? (nameOf.get(item.deletedBy) ?? null)
            : null,
          reason: item.deleteReason,
          mergedInto: item.mergedInto,
          restorableUntil: new Date(
            item.deletedAt!.getTime() + RESTORE_DAYS * DAY_MS,
          ),
        })),
        page: query.page,
        pageSize: query.pageSize,
        total,
      };
    });
  }

  /**
   * LEAD-40: after 30 days a deleted lead and everything on it go for good. Notes, comments,
   * history, tasks and memberships follow through ON DELETE CASCADE.
   */
  async purge(scope: Scope, now = new Date()): Promise<number> {
    return this.tenantDb.run(scope, async (db) => {
      const removed = await purgeLeads(
        db,
        scope,
        new Date(now.getTime() - RESTORE_DAYS * DAY_MS),
      );
      if (removed.length > 0)
        await this.audit.record(
          {
            tenantId: scope.tenantId,
            userId: null,
            action: AuditAction.Delete,
            entity: 'lead',
            meta: { purged: removed.length, afterDays: RESTORE_DAYS },
          },
          db,
        );
      return removed.length;
    });
  }
}
