import { Injectable } from '@nestjs/common';
import { forbidden, notFound } from '../../../common/errors.js';
import { isId } from '../../../common/pagination.js';
import type { Actor } from '../../../common/rbac.js';
import { TenantDb } from '../../../core/tenancy/tenant-db.js';
import { AuditAction, AuditService } from '../../audit/audit.api.js';
import { ClientAccess } from '../../clients/clients.api.js';
import { LeadAccess } from '../../leads/leads.api.js';
import { TaskViewService } from '../shared/task-view.service.js';
import { workScope } from '../shared/work.access.js';
import type {
  CreateClientTaskDto,
  CreateTaskDto,
  EditTaskDto,
  ListTasksQueryDto,
} from './task.dto.js';
import { insertTask, listTasks, lockTask, saveTask } from './task.queries.js';
import { runsGa } from '../../access/access.api.js';

/** Section 9.3: the to-dos of a lead, of a client and personal ones (TASK-1, TASK-2, SIG-2). */
@Injectable()
export class TasksService {
  constructor(
    private readonly tenantDb: TenantDb,
    private readonly leadAccess: LeadAccess,
    private readonly clientAccess: ClientAccess,
    private readonly taskViews: TaskViewService,
    private readonly audit: AuditService,
  ) {}

  /**
   * Section 17.14 GET /tasks: one's own, or every task of the GA for the GA director (`team=1`).
   * Changed 27/11/2026: a line manager no longer sees the tasks of their line, which name the
   * line's customers.
   */
  async list(actor: Actor, query: ListTasksQueryDto) {
    const scope = workScope(actor);
    return this.tenantDb.run(scope, async (db) => {
      // Decided 04/12/2026: the director and Admin see everyone's tasks
      if (query.team && !runsGa(actor)) throw forbidden();
      const items = await listTasks(db, actor, scope.tenantId, query);
      return { items: await this.taskViews.views(actor, scope, items, db) };
    });
  }

  /** TASK-1: a personal task, or one on a client the person owns (NOTE-5). */
  async create(actor: Actor, dto: CreateTaskDto): Promise<{ id: string }> {
    if (dto.clientId) return this.createForClient(actor, dto.clientId, dto);
    const scope = workScope(actor);
    return this.tenantDb.run(scope, async (db) => {
      const id = await insertTask(db, {
        tenantId: scope.tenantId,
        title: dto.title,
        dueAt: dto.dueAt,
        source: 'APP',
        createdBy: actor.id,
      });
      await this.audit.record(
        {
          tenantId: scope.tenantId,
          userId: actor.id,
          action: AuditAction.Create,
          entity: 'task',
          entityId: id,
          meta: { kind: 'personal' },
        },
        db,
      );
      return { id };
    });
  }

  /** Section 17.8: a task on a client; from a care opportunity when `signal` is given (SIG-2). */
  async createForClient(
    actor: Actor,
    clientId: string,
    dto: CreateClientTaskDto,
  ): Promise<{ id: string }> {
    const scope = workScope(actor);
    return this.tenantDb.run(scope, async (db) => {
      const client = await this.clientAccess.ownedClient(actor, clientId, db);
      const id = await insertTask(db, {
        tenantId: scope.tenantId,
        clientId,
        agentCode: actor.agentCode ?? client.ownerAgentCodes[0] ?? null,
        title: dto.title,
        dueAt: dto.dueAt,
        source: dto.signal ? 'SIGNAL' : 'APP',
        signal: dto.signal,
        createdBy: actor.id,
      });
      await this.audit.record(
        {
          tenantId: scope.tenantId,
          userId: actor.id,
          action: AuditAction.Create,
          entity: 'task',
          entityId: id,
          meta: { clientId, signal: dto.signal },
        },
        db,
      );
      return { id };
    });
  }

  /** TASK-2: change, finish, reopen or cancel any task the person may work on. */
  async update(actor: Actor, id: string, dto: EditTaskDto): Promise<void> {
    const scope = workScope(actor);
    if (!isId(id)) throw notFound();
    await this.tenantDb.run(scope, async (db) => {
      const task = await lockTask(db, scope.tenantId, id);
      if (!task) throw notFound();
      if (task.leadId) {
        // LEAD-7: 404 for a lead out of sight, 403 lead_not_yours for one only read
        await this.leadAccess.requireWorkable(actor, task.leadId, db);
      } else if (task.clientId) {
        await this.clientAccess.ownedClient(actor, task.clientId, db);
      } else if (task.createdBy !== actor.id) throw notFound();
      const next = { ...task };
      if (dto.title !== undefined && dto.title !== null) next.title = dto.title;
      if (dto.dueAt !== undefined && dto.dueAt !== null) next.dueAt = dto.dueAt;
      if (dto.cancelled === true) next.status = 'CANCELLED';
      if (dto.done === true && next.status !== 'DONE') {
        next.status = 'DONE';
        next.doneAt = new Date();
        next.doneBy = actor.id;
      }
      if (
        (dto.done === false || dto.cancelled === false) &&
        next.status !== 'OPEN'
      ) {
        next.status = 'OPEN';
        next.doneAt = null;
        next.doneBy = null;
      }
      await saveTask(db, scope.tenantId, id, next);
      await this.audit.record(
        {
          tenantId: scope.tenantId,
          userId: actor.id,
          action: AuditAction.Update,
          entity: 'task',
          entityId: id,
          meta: { fields: Object.keys(dto) },
        },
        db,
      );
    });
  }
}
