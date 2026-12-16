import { HttpStatus, Injectable } from '@nestjs/common';
import { ApiException, ErrorCode } from '../../../common/errors.js';
import type { Actor } from '../../../common/rbac.js';
import { TenantDb } from '../../../core/tenancy/tenant-db.js';
import { AuditAction, AuditService } from '../../audit/audit.api.js';
import { dropRemovedLeads } from '../../assignments/assignments.api.js';
import { LeadAccess } from '../shared/lead.access.js';
import { insertHistory, updateLead } from '../shared/lead.queries.js';
import { LeadReassignService } from '../shared/lead-reassign.service.js';
import { keptLeadValues } from './lead-merge.rules.js';
import { moveLeadRecords, softDeleteLead } from './lead-removal.queries.js';
import { TaskStoreService } from '../activity/task-store.service.js';
import { CampaignStoreService } from '../shared/campaign-store.service.js';

/** LEAD-41: two leads of one customer become one (leads.manage). */
@Injectable()
export class LeadMergeService {
  constructor(
    private readonly tenantDb: TenantDb,
    private readonly leadAccess: LeadAccess,
    private readonly hooks: LeadReassignService,
    private readonly audit: AuditService,
    private readonly taskStore: TaskStoreService,
    private readonly campaignStore: CampaignStoreService,
  ) {}

  /**
   * LEAD-41: the customer changed number. `mergeId` folds into `keepId`: notes, contacts, tasks,
   * comments, history and campaign memberships move; the kept lead fills its blanks from the other;
   * the other goes to the bin for good. Both are audited.
   */
  async merge(actor: Actor, keepId: string, mergeId: string): Promise<void> {
    const scope = this.leadAccess.managerScopeOf(actor);
    if (keepId === mergeId)
      throw new ApiException(HttpStatus.BAD_REQUEST, ErrorCode.InvalidInput);
    const now = new Date();
    await this.tenantDb.run(scope, async (db) => {
      const keep = await this.leadAccess.requireVisible(actor, keepId, db);
      const gone = await this.leadAccess.requireVisible(actor, mergeId, db);
      if (keep.clientId && gone.clientId && keep.clientId !== gone.clientId)
        throw new ApiException(
          HttpStatus.CONFLICT,
          ErrorCode.LeadMergeConflict,
        );

      const move = [scope.tenantId, gone.id, keep.id];
      await moveLeadRecords(db, move);
      // LEAD-22: the other lead's automatic contact task has no purpose now
      await this.taskStore
        .get()
        .cancelAutoAssignTask(db, scope.tenantId, gone.id);
      await this.taskStore.get().moveTasks(db, move, keep.assignedAgentCode);
      // A campaign the kept lead is already in keeps one membership
      await this.campaignStore.get().moveMemberships(db, move);

      const kept = keptLeadValues(keep, gone, now);
      // The other lead's link moves to the kept one; the unique index allows one at a time
      if (gone.clientId)
        await updateLead(
          db,
          { id: gone.id, tenantId: scope.tenantId },
          {
            clientId: null,
            linkStatus: null,
            linkedBy: null,
            linkedAt: null,
          },
        );
      await updateLead(db, { id: keep.id, tenantId: scope.tenantId }, kept);
      await insertHistory(db, {
        tenantId: scope.tenantId,
        leadId: keep.id,
        field: 'merge',
        oldValue: gone.phone,
        note: gone.fullName,
        changedBy: actor.id,
        changedAt: now,
      });
      await softDeleteLead(
        db,
        gone,
        actor.id,
        `Gộp vào lead ${keep.fullName}`,
        now,
        keep.id,
      );
      await this.hooks.reassigned(scope, [keep.id, gone.id], now, db);
      // Decided 16/12/2026: pending assignment requests let the merged lead go, or are cancelled
      const requests = await dropRemovedLeads(
        db,
        scope.tenantId,
        [gone.id],
        actor.id,
        now,
      );
      for (const [lead, action, meta] of [
        [keep, AuditAction.Update, { mergedFrom: gone.id }],
        [gone, AuditAction.Delete, { mergedInto: keep.id, requests }],
      ] as const)
        await this.audit.record(
          {
            tenantId: scope.tenantId,
            userId: actor.id,
            action,
            entity: 'lead',
            entityId: lead.id,
            meta,
          },
          db,
        );
    });
  }
}
