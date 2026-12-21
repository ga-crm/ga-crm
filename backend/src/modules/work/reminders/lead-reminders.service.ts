import { Injectable } from '@nestjs/common';
import { Permission } from '../../../common/rbac.js';
import type { Grants, Scope } from '../../../common/rbac.js';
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
      const count = await this.leadCounts.overdueCount(actor, now);
      if (count === 0) continue;
      await this.notifications.notify(scope, [person.id], {
        type: 'TEAM_OVERDUE',
        data: { count },
        // Decided 16/12/2026 (owner): the overdue leads themselves, which a line manager now opens
        // (decided 15/12/2026) instead of a report of figures
        link: '/leads?tab=overdue',
      });
    }
  }

  /**
   * Decided 22/12/2026 (owner): each morning, the leads past the care cadence of their care result
   * ("cập nhật tối thiểu N ngày 1 lần", Danh mục lead): one notice to each agent holding some, and to
   * each line manager (UM, BM) the number in their line. The morning round runs once a day.
   */
  async careDue(scope: Scope, grants: Grants, now: Date): Promise<void> {
    const due = await this.leadCounts.careDueByAgent(scope, now);
    if (due.length === 0) return;
    for (const { agentCode, ids } of due)
      await this.notifications.notifyAgent(
        scope,
        agentCode,
        ids.length === 1
          ? {
              type: 'LEAD_CARE_DUE',
              data: { count: 1, leadId: ids[0] },
              link: `/leads/${ids[0]}`,
            }
          : {
              type: 'LEAD_CARE_DUE',
              data: { count: ids.length },
              link: '/leads?tab=careDue',
            },
      );
    const people = await this.tenantDb.run(scope, (db) =>
      activeUsers(db, scope.tenantId),
    );
    for (const person of people) {
      const actor = actorOf({ ...person, tenantId: scope.tenantId }, grants);
      if (actor.reach !== 'DOWNLINE') continue;
      const count = await this.leadCounts.careDueCount(actor, now);
      if (count === 0) continue;
      await this.notifications.notify(scope, [person.id], {
        type: 'TEAM_CARE_DUE',
        data: { count },
        link: '/leads?tab=careDue',
      });
    }
  }
}
