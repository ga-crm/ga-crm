import { Injectable } from '@nestjs/common';
import type { EntityManager } from 'typeorm';
import { Role } from '../../../common/rbac.js';
import { isId } from '../../../common/pagination.js';
import type { Actor, Scope } from '../../../common/rbac.js';
import { AgentsService } from '../../agents/agents.api.js';
import { NotificationsService } from '../delivery/notifications.service.js';
import { NotificationUsersService } from '../shared/notification-users.service.js';
import { watchersHearComment } from '../shared/notice-roles.rules.js';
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
 * Who hears of an activity in the GA, worked out on the server (SCOPE-2): every line manager (UM,
 * BM) above the agent on the agent tree (decided 16/12/2026, owner). Since 23/12/2026 the GA
 * director and Admin hear only the comments of UM and BM (`shared/notice-roles.rules.ts`).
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
   * Asks for the notice in the caller's transaction, so a change that rolls back tells nobody.
   * Nobody hears what they did themselves. A manager without an active account is not replaced
   * (NTF-5), and an agent right under the director has no line manager to tell.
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
      await this.lineManagers(actor, await this.watchers(actor, db), db),
      teamNotice(activity, actor.id, recordId, new Date()),
      db,
    );
  }

  /**
   * Decided 15/12/2026 (owner): an agent's comment on a lead or a client reaches the managers above
   * the agent, one notice per comment that opens it, and nobody can turn it off (`ALWAYS_ON`).
   * Decided 23/12/2026: the GA director and Admin hear it when a UM or BM comments on a customer
   * someone else looks after (`ofOthers`), no longer what a FC writes. `except` are the people the
   * comment already reached (its assignee or owners, those mentioned), who hear it once. A comment
   * by the director or Admin, who watch the agents, tells nobody more.
   */
  async commented(
    actor: Actor,
    on: { leadId: string } | { clientId: string },
    options: { except: readonly string[]; ofOthers: boolean },
    db: EntityManager,
  ): Promise<void> {
    if (!actor.tenantId) return;
    if (actor.roles.includes(Role.GAD) || actor.roles.includes(Role.Admin))
      return;
    const scope = { tenantId: actor.tenantId };
    const skip = new Set(options.except);
    const watchers = await this.watchers(actor, db);
    const told = [
      ...(await this.lineManagers(actor, watchers, db)),
      ...(watchersHearComment(actor.roles, options.ofOthers) ? watchers : []),
    ].filter((id) => !skip.has(id));
    if (told.length === 0) return;
    await this.notifications.notifyLater(
      scope,
      told,
      commentNotice(on, actor.id),
      db,
    );
  }

  /** The GA director and Admin, but the actor. */
  private async watchers(actor: Actor, db: EntityManager): Promise<string[]> {
    const users = await this.users
      .get()
      .withRoles(db, actor.tenantId!, actor.id, [Role.GAD, Role.Admin]);
    return users.map((user) => user.id);
  }

  /**
   * Every manager above the agent, never the actor. The director heads the tree and Admin sits
   * right under them, but they watch the GA instead of leading a line, so they are left out.
   */
  private async lineManagers(
    actor: Actor,
    watchers: readonly string[],
    db: EntityManager,
  ): Promise<string[]> {
    if (!actor.agentCode) return [];
    const scope = { tenantId: actor.tenantId! };
    const above = await this.agents.managersAbove(scope, actor.agentCode, db);
    const managers = await this.notifications.usersByAgent(scope, above, db);
    return [...new Set(managers.values())].filter(
      (id) => id !== actor.id && !watchers.includes(id),
    );
  }
}
