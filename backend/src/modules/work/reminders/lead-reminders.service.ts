import { Injectable } from '@nestjs/common';
import { Permission } from '../../../common/rbac.js';
import type { Actor, Grants, Scope } from '../../../common/rbac.js';
import { TenantDb } from '../../../core/tenancy/tenant-db.js';
import { actorOf } from '../../access/access.api.js';
import {
  appointmentsSoon,
  LeadCountsService,
  LeadDeadlineService,
  leadsNearDeadline,
} from '../../leads/leads.api.js';
import {
  APPOINTMENT_NOTICE_MS,
  DEADLINE_WARNING_MS,
  NotificationsService,
} from '../../notifications/notifications.api.js';
import type { NotificationType } from '../../notifications/notifications.api.js';
import { activeUsers } from '../../users/users.api.js';

/** TASK-7 and NTF-2: the reminders about leads, as steps of the reminder round (RemindersJob). */
@Injectable()
export class LeadRemindersService {
  constructor(
    private readonly tenantDb: TenantDb,
    private readonly leadDeadlines: LeadDeadlineService,
    private readonly leadCounts: LeadCountsService,
    private readonly notifications: NotificationsService,
  ) {}

  /** TASK-7: 15 minutes before an appointment (LEAD-31 at APPOINTMENT). */
  async appointments(scope: Scope, now: Date): Promise<void> {
    const soon = await this.tenantDb.run(scope, (db) =>
      appointmentsSoon(
        db,
        scope.tenantId,
        now,
        new Date(now.getTime() + APPOINTMENT_NOTICE_MS),
      ),
    );
    if (soon.length === 0) return;
    const keyOf = (lead: (typeof soon)[number]) =>
      `appt:${lead.id}:${lead.at.getTime()}`;
    const fresh = await this.notifications.claim(scope, soon.map(keyOf));
    for (const lead of soon.filter((item) => fresh.has(keyOf(item))))
      await this.notifications.notifyAgent(scope, lead.agentCode, {
        type: 'APPOINTMENT_SOON',
        data: { leadId: lead.id, at: lead.at.toISOString() },
        link: `/leads/${lead.id}`,
      });
  }

  /** NTF-2: "lead sắp quá hạn" (LEAD-29), four hours before the deadline, one notice per agent. */
  async deadlines(scope: Scope, now: Date): Promise<void> {
    const deadline = await this.leadDeadlines.contactDeadlineMs(scope);
    const closing = await this.tenantDb.run(scope, (db) =>
      leadsNearDeadline(
        db,
        scope.tenantId,
        new Date(now.getTime() - deadline),
        new Date(now.getTime() - deadline + DEADLINE_WARNING_MS),
      ),
    );
    if (closing.length === 0) return;
    const keyOf = (lead: (typeof closing)[number]) =>
      `deadline:${lead.id}:${lead.assignedAt.getTime()}`;
    const fresh = await this.notifications.claim(scope, closing.map(keyOf));
    const byAgent = new Map<string, string[]>();
    for (const lead of closing.filter((item) => fresh.has(keyOf(item))))
      byAgent.set(lead.agentCode, [
        ...(byAgent.get(lead.agentCode) ?? []),
        lead.id,
      ]);
    for (const [agentCode, ids] of byAgent)
      await this.notifications.notifyAgent(
        scope,
        agentCode,
        ids.length === 1
          ? {
              type: 'LEAD_DEADLINE_SOON',
              data: { count: 1, leadId: ids[0] },
              link: `/leads/${ids[0]}`,
            }
          : {
              type: 'LEAD_DEADLINE_SOON',
              data: { count: ids.length },
              link: '/leads?tab=mine',
            },
      );
  }

  /**
   * NTF-2: managers get the number of overdue leads of their line on the agent tree, or of the GA
   * (LEAD-29). A line manager opens the report, which has a row per agent; the others the list.
   */
  async teamOverdue(scope: Scope, grants: Grants, now: Date): Promise<void> {
    await this.tellManagers(scope, grants, {
      type: 'TEAM_OVERDUE',
      // Decided 16/12/2026 (owner): the overdue leads themselves, which a line manager now opens
      // (decided 15/12/2026) instead of a report of figures
      tab: 'overdue',
      count: (actor) => this.leadCounts.overdueCount(actor, now),
    });
  }

  /**
   * Decided 22/12/2026 (owner): each morning, the leads past the care cadence of their care result
   * ("cập nhật tối thiểu N ngày 1 lần", Danh mục lead): one notice to each agent holding some, and
   * their number to the managers. The morning round runs once a day.
   */
  async careDue(scope: Scope, grants: Grants, now: Date): Promise<void> {
    const due = await this.leadCounts.careDueByAgent(scope, now);
    if (due.length === 0) return;
    await this.tellHolders(scope, due, 'LEAD_CARE_DUE', 'careDue');
    await this.tellManagers(scope, grants, {
      type: 'TEAM_CARE_DUE',
      tab: 'careDue',
      count: (actor) => this.leadCounts.careDueCount(actor, now),
    });
  }

  /**
   * Decided 22/12/2026 (owner): each morning, the leads whose promised day is over with no care
   * logged since ("Quá hẹn chưa cập nhật"), told as the care cadence is.
   */
  async nextMissed(scope: Scope, grants: Grants, now: Date): Promise<void> {
    const missed = await this.leadCounts.nextMissedByAgent(scope, now);
    if (missed.length === 0) return;
    await this.tellHolders(scope, missed, 'LEAD_NEXT_MISSED', 'nextMissed');
    await this.tellManagers(scope, grants, {
      type: 'TEAM_NEXT_MISSED',
      tab: 'nextMissed',
      count: (actor) => this.leadCounts.nextMissedCount(actor, now),
    });
  }

  /** One notice to each agent: opens the lead when there is one, else the list's tab. */
  private async tellHolders(
    scope: Scope,
    held: { agentCode: string; ids: string[] }[],
    type: NotificationType,
    tab: string,
  ): Promise<void> {
    for (const { agentCode, ids } of held)
      await this.notifications.notifyAgent(
        scope,
        agentCode,
        ids.length === 1
          ? {
              type,
              data: { count: 1, leadId: ids[0] },
              link: `/leads/${ids[0]}`,
            }
          : { type, data: { count: ids.length }, link: `/leads?tab=${tab}` },
      );
  }

  /**
   * The number of such leads to everyone who watches agents: line managers (UM, BM) for their line,
   * the GA director and Admin for the GA (decided 22/12/2026, owner, for every notice about agents).
   */
  private async tellManagers(
    scope: Scope,
    grants: Grants,
    notice: {
      type: NotificationType;
      tab: string;
      count: (actor: Actor) => Promise<number>;
    },
  ): Promise<void> {
    const people = await this.tenantDb.run(scope, (db) =>
      activeUsers(db, scope.tenantId),
    );
    for (const person of people) {
      const actor = actorOf({ ...person, tenantId: scope.tenantId }, grants);
      const manages =
        actor.reach === 'DOWNLINE' ||
        actor.reach === 'TENANT' ||
        actor.permissions.includes(Permission.LeadsManage);
      if (!manages) continue;
      const count = await notice.count(actor);
      if (count === 0) continue;
      await this.notifications.notify(scope, [person.id], {
        type: notice.type,
        data: { count },
        link: `/leads?tab=${notice.tab}`,
      });
    }
  }
}
