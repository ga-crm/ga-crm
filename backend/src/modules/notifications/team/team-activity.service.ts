import { Injectable } from '@nestjs/common';
import type { EntityManager } from 'typeorm';
import { Role } from '../../../common/rbac.js';
import { isId } from '../../../common/pagination.js';
import type { Actor, Scope } from '../../../common/rbac.js';
import { AgentsService } from '../../agents/agents.api.js';
import { NotificationsService } from '../delivery/notifications.service.js';
import { NotificationUsersService } from '../shared/notification-users.service.js';
import { commentNotice, teamNotice } from './team-activity.rules.js';
import type { TeamActivity } from './team-activity.rules.js';

/**
 * Decided 16/12/2026 (owner): names the leads or clients team notices list, leaving out those gone.
 * The leads and clients modules depend on this one, so they register at start-up instead of being
 * imported (docs/kien-truc-backend.md, section 6.2).
 */
export type NoticeRecordNamer = (
  db: EntityManager,
  scope: Scope,
  ids: string[],
) => Promise<{ id: string; name: string }[]>;

/**
 * Who hears of an activity in the GA, worked out on the server (SCOPE-2): every manager above the
 * agent on the agent tree (decided 16/12/2026, owner, in place of only the direct manager decided
 * 09/12/2026), and the GA director and Admin, who hear of everyone's.
 */
@Injectable()
export class TeamActivityService {
  private readonly namers = new Map<'leads' | 'clients', NoticeRecordNamer>();

  constructor(
    private readonly agents: AgentsService,
    private readonly notifications: NotificationsService,
    private readonly users: NotificationUsersService,
  ) {}

  onRecordNames(kind: 'leads' | 'clients', namer: NoticeRecordNamer): void {
    this.namers.set(kind, namer);
  }

  /** The names of these leads or clients, keyed `record:<id>`; those gone are left out. */
  async recordNames(
    kind: 'leads' | 'clients',
    scope: Scope,
    ids: string[],
    db: EntityManager,
  ): Promise<Map<string, string>> {
    const namer = this.namers.get(kind);
    const wanted = [...new Set(ids.filter(isId))];
    if (!namer || wanted.length === 0) return new Map();
    const rows = await namer(db, scope, wanted);
    return new Map(rows.map((row) => [`record:${row.id}`, row.name]));
  }

  /**
   * Asks for the notice in the caller's transaction, so a change that rolls back tells nobody. Each
   * person gets one even when they are both the manager and the director, and never about what
   * they did themselves. A manager without an active account is not replaced (NTF-5).
   */
  async tell(
    actor: Actor,
    activity: TeamActivity,
    recordId: string,
    db: EntityManager,
  ): Promise<void> {
    if (!actor.tenantId) return;
    const scope = { tenantId: actor.tenantId };
    await this.notifications.notifyLater(
      scope,
      await this.audience(actor, db),
      teamNotice(activity, actor.id, recordId, new Date()),
      db,
    );
  }

  /**
   * Decided 15/12/2026 (owner): an agent's comment on a lead or a client reaches the GA director,
   * Admin and the managers above the agent (all of them since 16/12/2026), one notice per comment that opens it, and nobody can turn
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

  /** Every manager above the agent, the GA director and Admin, each once, never the actor. */
  private async audience(actor: Actor, db: EntityManager): Promise<string[]> {
    const scope = { tenantId: actor.tenantId! };
    const above = actor.agentCode
      ? await this.agents.managersAbove(scope, actor.agentCode, db)
      : [];
    const managers = await this.notifications.usersByAgent(scope, above, db);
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
