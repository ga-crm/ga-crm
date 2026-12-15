import { Injectable } from '@nestjs/common';
import type { EntityManager } from 'typeorm';
import { Role } from '../../../common/rbac.js';
import type { Actor } from '../../../common/rbac.js';
import { AgentsService } from '../../agents/agents.api.js';
import { NotificationsService } from '../delivery/notifications.service.js';
import { NotificationUsersService } from '../shared/notification-users.service.js';
import { commentNotice, teamNotice } from './team-activity.rules.js';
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
    await this.notifications.notifyLater(
      scope,
      await this.audience(actor, db),
      teamNotice(activity, actor.id, new Date()),
      db,
    );
  }

  /**
   * Decided 15/12/2026 (owner): an agent's comment on a lead or a client reaches the GA director,
   * Admin and the agent's direct manager, one notice per comment that opens it, and nobody can turn
   * it off (`ALWAYS_ON`). `except` are the people the comment already reached (its assignee or
   * owners, those mentioned), who hear it once. A comment by the director or Admin, who watch the
   * agents, tells nobody more.
   */
  async commented(
    actor: Actor,
    on: { leadId: string } | { clientId: string },
    except: readonly string[],
    db: EntityManager,
  ): Promise<void> {
    if (!actor.tenantId) return;
    if (actor.roles.includes(Role.GAD) || actor.roles.includes(Role.Admin))
      return;
    const scope = { tenantId: actor.tenantId };
    const skip = new Set(except);
    const told = (await this.audience(actor, db)).filter(
      (id) => !skip.has(id),
    );
    if (told.length === 0) return;
    await this.notifications.notifyLater(
      scope,
      told,
      commentNotice(on, actor.id),
      db,
    );
  }

  /** The agent's direct manager, the GA director and Admin, each once, never the actor. */
  private async audience(actor: Actor, db: EntityManager): Promise<string[]> {
    const scope = { tenantId: actor.tenantId! };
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
    return [...told];
  }
}
