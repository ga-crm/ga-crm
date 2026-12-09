import { Injectable } from '@nestjs/common';
import type { EntityManager } from 'typeorm';
import { Role } from '../../../common/rbac.js';
import type { Actor } from '../../../common/rbac.js';
import { AgentsService } from '../../agents/agents.api.js';
import { NotificationsService } from '../delivery/notifications.service.js';
import { NotificationUsersService } from '../shared/notification-users.service.js';
import { teamNotice } from './team-activity.rules.js';
import type { TeamActivity } from './team-activity.rules.js';

/**
 * Decided 09/12/2026 (owner): who hears of an activity in the GA. The agent's direct manager on the
 * agent tree (an FC's team leader, a team leader's head of department), and the GA director and
 * Admin, who hear of everyone's. Worked out on the server (SCOPE-2).
 */
@Injectable()
export class TeamActivityService {
  constructor(
    private readonly agents: AgentsService,
    private readonly notifications: NotificationsService,
    private readonly users: NotificationUsersService,
  ) {}

  /**
   * Asks for the notice in the caller's transaction, so a change that rolls back tells nobody. Each
   * person gets one even when they are both the manager and the director, and never about what
   * they did themselves. A manager without an active account is not replaced (NTF-5).
   */
  async tell(
    actor: Actor,
    activity: TeamActivity,
    db: EntityManager,
  ): Promise<void> {
    if (!actor.tenantId) return;
    const scope = { tenantId: actor.tenantId };
    const manager = actor.agentCode
      ? await this.agents.directManager(scope, actor.agentCode, db)
      : null;
    const managers = await this.notifications.usersByAgent(
      scope,
      manager ? [manager] : [],
      db,
    );
    const running = await this.users
      .get()
      .withRoles(db, scope.tenantId, actor.id, [Role.GAD, Role.Admin]);
    const told = new Set([
      ...managers.values(),
      ...running.map((user) => user.id),
    ]);
    told.delete(actor.id);
    await this.notifications.notifyLater(
      scope,
      [...told],
      teamNotice(activity, actor.id, new Date()),
      db,
    );
  }
}
