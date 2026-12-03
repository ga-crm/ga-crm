import { Injectable } from '@nestjs/common';
import type { EntityManager } from 'typeorm';
import { Permission, Role } from '../../../common/rbac.js';
import type { Actor, Scope } from '../../../common/rbac.js';
import { TenantDb } from '../../../core/tenancy/tenant-db.js';
import {
  ImportFilesService,
  isActiveStatus,
  ownedClients,
  premiumsDue,
} from '../../clients/clients.api.js';
import { LeadCountsService, newLeadsOn } from '../../leads/leads.api.js';
import { openTasksDueBefore } from '../shared/task.queries.js';
import { TaskViewService } from '../shared/task-view.service.js';
import { workScope } from '../shared/work.access.js';
import { workingAgents } from '../shared/work-people.queries.js';
import {
  addDays,
  dayStart,
  STALE_UPLOAD_DAYS,
  vietnamDay,
  weekDayMonths,
} from '../shared/work.rules.js';

const DAY_MS = 86_400_000;

/** TASK-5 + section 16.2: the "Hôm nay" board. The AI assistant reads it too (my_day). */
@Injectable()
export class TodayService {
  constructor(
    private readonly tenantDb: TenantDb,
    private readonly leadCounts: LeadCountsService,
    private readonly taskViews: TaskViewService,
    private readonly importFiles: ImportFilesService,
  ) {}

  /**
   * TASK-5 + section 16.2: what the person should do today. Agents: tasks due today and late, their
   * lead counts, clients with a premium due within 7 days or a birthday this week. Managers also see
   * their line's overdue leads; whoever sees every lead, the unassigned and today's new leads, and how
   * fresh each agent's Success upload is.
   */
  async today(actor: Actor) {
    const scope = workScope(actor);
    const now = new Date();
    const today = vietnamDay(now);
    const startOfToday = dayStart(today);
    const manages = actor.permissions.includes(Permission.LeadsManage);
    const counts = await this.leadCounts.counts(actor);
    return this.tenantDb.run(scope, async (db) => {
      const tasks = await openTasksDueBefore(
        db,
        actor,
        scope.tenantId,
        dayStart(addDays(today, 1)),
      );
      const views = await this.taskViews.views(actor, scope, tasks, db);
      // TASK-5: the person's own clients
      const care = actor.agentCode
        ? await this.careToday(db, scope, actor.agentCode, today)
        : { premiumDue: [], birthdays: [] };
      let newLeadsToday: number | null = null;
      if (manages) newLeadsToday = await newLeadsOn(db, scope.tenantId, today);
      return {
        today,
        tasks: {
          overdue: views.filter((task) => new Date(task.dueAt) < startOfToday),
          today: views.filter((task) => new Date(task.dueAt) >= startOfToday),
        },
        leads: counts,
        care,
        isManager: actor.reach === 'DOWNLINE' || actor.reach === 'TENANT',
        manages,
        newLeadsToday,
        uploads:
          manages || actor.roles.includes(Role.GAD)
            ? await this.uploads(db, scope, now)
            : null,
      };
    });
  }

  /** TASK-5: clients with a premium due within 7 days or a birthday this week. */
  private async careToday(
    db: EntityManager,
    scope: Scope,
    agentCode: string,
    today: string,
  ) {
    const owned = await ownedClients(db, scope.tenantId, agentCode);
    const nameOf = new Map(owned.map((client) => [client.id, client.name]));
    const policies = nameOf.size
      ? await premiumsDue(
          db,
          scope.tenantId,
          [...nameOf.keys()],
          today,
          addDays(today, 7),
        )
      : [];
    const week = weekDayMonths(today);
    const dayOf = new Map(week.map((item) => [item.dayMonth, item.day]));
    return {
      premiumDue: policies
        .filter((policy) => isActiveStatus(policy.status))
        .slice(0, 20)
        .map((policy) => ({
          clientId: policy.holderClientId,
          name: nameOf.get(policy.holderClientId) ?? '',
          policyNo: policy.policyNo,
          date: policy.premiumDueDate,
          amountVnd: Number(policy.basePremiumVnd),
        })),
      birthdays: owned
        .filter(
          (client) => client.birthDayMonth && dayOf.has(client.birthDayMonth),
        )
        .map((client) => ({
          clientId: client.id,
          name: client.name,
          date: dayOf.get(client.birthDayMonth!)!,
          isToday: dayOf.get(client.birthDayMonth!) === today,
        }))
        .sort((a, b) => a.date.localeCompare(b.date))
        .slice(0, 20),
    };
  }

  /** Section 16.2: each agent's last Success upload; over 14 days is stale. */
  private async uploads(db: EntityManager, scope: Scope, now: Date) {
    const agents = await workingAgents(db, scope.tenantId);
    const uploads = await this.importFiles.lastSuccessUploads(
      db,
      scope.tenantId,
    );
    return agents.map((agent) => {
      const lastUploadAt = uploads.get(agent.agentCode) ?? null;
      return {
        ...agent,
        lastUploadAt,
        stale:
          !lastUploadAt ||
          now.getTime() - lastUploadAt.getTime() > STALE_UPLOAD_DAYS * DAY_MS,
      };
    });
  }
}
