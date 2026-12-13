import { Injectable } from '@nestjs/common';
import type { EntityManager } from 'typeorm';
import type { LeadTask } from './lead-task.types.js';

/** What leads does to the tasks of its leads, inside the caller's transaction. */
export interface TaskStore {
  /** LEAD-22: the automatic contact tasks of these leads end with a reassignment. */
  cancelAutoAssignTasks(
    db: EntityManager,
    tenantId: string,
    leadIds: string[],
  ): Promise<void>;
  /** Decided 13/12/2026: a reassigned lead's open tasks go to its new agent. */
  handOverOpenTasks(
    db: EntityManager,
    tenantId: string,
    leadIds: string[],
    agentCode: string,
  ): Promise<void>;
  /** Decided 27/11/2026: a lead back in the pool takes its agent's open tasks with it. */
  cancelOpenTasks(
    db: EntityManager,
    tenantId: string,
    leadIds: string[],
  ): Promise<void>;
  insertTasks(
    db: EntityManager,
    rows: Partial<LeadTask> | Partial<LeadTask>[],
  ): Promise<void>;
  /** The contact tasks of an import, a chunk per statement. */
  insertTaskRows(db: EntityManager, rows: Partial<LeadTask>[]): Promise<void>;
  /** LEAD-31: a new next action replaces the open task of the one before. */
  cancelNextActionTasks(
    db: EntityManager,
    tenantId: string,
    leadId: string,
  ): Promise<void>;
  /** The first contact recorded closes the automatic contact task. */
  completeAutoAssignTasks(
    db: EntityManager,
    tenantId: string,
    leadId: string,
    doneAt: Date,
    doneBy: string,
  ): Promise<void>;
  /** The lead page: its tasks except the cancelled ones, soonest first. */
  tasksOfLead(
    db: EntityManager,
    owned: { tenantId: string; leadId: string },
  ): Promise<LeadTask[]>;
  saveTask(db: EntityManager, values: Partial<LeadTask>): Promise<LeadTask>;
  findLeadTask(
    db: EntityManager,
    where: { id: string; tenantId: string; leadId: string },
  ): Promise<LeadTask | null>;
  updateTask(
    db: EntityManager,
    id: string,
    patch: Partial<LeadTask>,
  ): Promise<void>;
  /** LEAD-40: the open tasks of a deleted lead stop with it; a restore reopens them. */
  suspendLeadTasks(
    db: EntityManager,
    tenantId: string,
    leadId: string,
  ): Promise<void>;
  reopenSuspendedTasks(
    db: EntityManager,
    tenantId: string,
    leadId: string,
  ): Promise<void>;
  /** PDP-6: task titles are written by people. `owned` is [tenant, lead]. */
  eraseTaskTitles(db: EntityManager, owned: string[]): Promise<void>;
  /** LEAD-41: the merged lead's automatic contact task has no purpose now. */
  cancelAutoAssignTask(
    db: EntityManager,
    tenantId: string,
    leadId: string,
  ): Promise<void>;
  /** LEAD-41: `move` is [tenant, merged lead, kept lead]; the tasks go to the kept lead's agent. */
  moveTasks(
    db: EntityManager,
    move: string[],
    agentCode: string | null,
  ): Promise<void>;
  /**
   * Decided 11/12/2026: how many tasks each lead, or each client (only tasks not also on a lead),
   * has, counted before they are deleted.
   */
  taskCounts(
    db: EntityManager,
    tenantId: string,
    of: 'lead' | 'client',
    ids: readonly string[],
  ): Promise<Map<string, number>>;
  /** Decided 11/12/2026: a deleted client's tasks go; one also on a lead stays with the lead. */
  releaseClientTasks(
    db: EntityManager,
    tenantId: string,
    clientIds: readonly string[],
  ): Promise<void>;
}

/**
 * `tasks` belongs to the work module, which depends on this one. So this module declares what it
 * does to the tasks of its leads and work registers it at start-up instead of being imported
 * (docs/kien-truc-backend.md, section 6.2).
 */
@Injectable()
export class TaskStoreService {
  private store?: TaskStore;

  register(store: TaskStore): void {
    this.store = store;
  }

  get(): TaskStore {
    if (!this.store)
      throw new Error('Nothing has registered the task store (work module)');
    return this.store;
  }
}
