import { Injectable } from '@nestjs/common';
import { notFound } from '../../../common/errors.js';
import type { Actor } from '../../../common/rbac.js';
import { TenantDb } from '../../../core/tenancy/tenant-db.js';
import { AuditAction, AuditService } from '../../audit/audit.api.js';
import { LeadAccess } from '../shared/lead.access.js';
import type { AddTaskDto, UpdateTaskDto } from './lead-activity.dto.js';
import { TaskStoreService } from './task-store.service.js';
import type { LeadTask } from './lead-task.types.js';

/** TASK-2: tasks on a lead, shared by its assignee and its supporters. */
@Injectable()
export class LeadTasksService {
  constructor(
    private readonly tenantDb: TenantDb,
    private readonly leadAccess: LeadAccess,
    private readonly audit: AuditService,
    private readonly taskStore: TaskStoreService,
  ) {}

  /** TASK-2 */
  async addTask(actor: Actor, id: string, dto: AddTaskDto) {
    return this.tenantDb.run(this.leadAccess.scopeOf(actor), async (db) => {
      // A supporter's task is the lead's task: it goes to the assignee's list, like any other
      const lead = await this.leadAccess.requireContributor(actor, id, db);
      const task = await this.taskStore.get().saveTask(db, {
        tenantId: lead.tenantId,
        leadId: lead.id,
        agentCode: lead.assignedAgentCode,
        title: dto.title,
        dueAt: dto.dueAt,
        status: 'OPEN',
        source: 'APP',
        createdBy: actor.id,
        createdAt: new Date(),
      });
      await this.audit.record(
        {
          tenantId: lead.tenantId,
          userId: actor.id,
          action: AuditAction.Create,
          entity: 'lead_task',
          entityId: lead.id,
        },
        db,
      );
      return { id: task.id };
    });
  }

  async updateTask(
    actor: Actor,
    id: string,
    taskId: string,
    dto: UpdateTaskDto,
  ) {
    return this.tenantDb.run(this.leadAccess.scopeOf(actor), async (db) => {
      const lead = await this.leadAccess.requireContributor(actor, id, db);
      const task = await this.taskStore.get().findLeadTask(db, {
        id: taskId,
        tenantId: lead.tenantId,
        leadId: lead.id,
      });
      if (!task) throw notFound();
      const patch: Partial<LeadTask> = {};
      if (dto.title !== undefined) patch.title = dto.title;
      if (dto.dueAt !== undefined) patch.dueAt = dto.dueAt;
      if (dto.done === true && task.status !== 'DONE')
        Object.assign(patch, {
          status: 'DONE',
          doneAt: new Date(),
          doneBy: actor.id,
        });
      if (dto.done === false && task.status !== 'OPEN')
        Object.assign(patch, { status: 'OPEN', doneAt: null, doneBy: null });
      if (Object.keys(patch).length > 0)
        await this.taskStore.get().updateTask(db, task.id, patch);
      await this.audit.record(
        {
          tenantId: lead.tenantId,
          userId: actor.id,
          action: AuditAction.Update,
          entity: 'lead_task',
          entityId: lead.id,
          meta: { fields: Object.keys(dto) },
        },
        db,
      );
      return { id: taskId };
    });
  }
}
