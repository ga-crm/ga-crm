import { Injectable } from '@nestjs/common';
import type { EntityManager } from 'typeorm';
import { isId } from '../../../common/pagination.js';
import type { Actor, Scope } from '../../../common/rbac.js';
import type { OutboxMessageData } from '../../../core/outbox/outbox.queries.js';
import { afterCommit } from '../../../core/persistence/after-commit.js';
import { enqueue } from '../../../core/persistence/outbox.js';
import { TenantDb } from '../../../core/tenancy/tenant-db.js';
import { actorOf } from '../../access/access.api.js';
import { RealtimeEvent, RealtimeService } from '../../realtime/realtime.api.js';
import { TenantSettingsService } from '../../tenants/tenants.api.js';
import { NotificationUsersService } from '../shared/notification-users.service.js';
import { hearsType } from '../shared/notice-roles.rules.js';
import { wantsInApp } from '../shared/notification.rules.js';
import type {
  NoticeData,
  NotificationType,
} from '../shared/notification.rules.js';
import {
  NOTIFICATION_REQUESTED,
  outboxNoticeKey,
} from './delivery.constants.js';
import { addToUnread, claimKeys, insertNotifications } from './delivery.queries.js';

export interface NotificationInput {
  type: NotificationType;
  /** Counts and ids only (NTF-4); `ids` lists the records a team notice is about. */
  data?: NoticeData;
  link: string;
  /** `data.count` is added to the person's unread notice with the same other data, if any. */
  adds?: boolean;
}

/** What a `notification.requested` outbox row carries: ids, a type, a link, counts (NTF-4). */
interface NotificationRequest extends NotificationInput {
  userIds: string[];
}

/**
 * Chapter 15: sending in-app notifications (NTF-1), honouring preferences (NTF-3) and who may
 * receive (NTF-5). A request asks for them in its own transaction with `notifyLater` /
 * `notifyAgentLater` (outbox, section 2.2); the worker's own rounds make them at once with
 * `notify` / `notifyAgent`.
 */
@Injectable()
export class NotificationsService {
  constructor(
    private readonly tenantDb: TenantDb,
    private readonly tenantSettings: TenantSettingsService,
    private readonly realtime: RealtimeService,
    private readonly users: NotificationUsersService,
  ) {}

  /**
   * CMT-5: active users of a GA as the API sees them, by id or by a name / email search, so a
   * module can ask whether each may see a record before they are mentioned.
   */
  async activeActors(
    scope: Scope,
    options: { ids?: string[]; q?: string; except?: string; limit?: number },
    outer?: EntityManager,
  ): Promise<Actor[]> {
    return this.tenantDb.run(
      scope,
      async (db) => {
        const users = await this.users.get().active(db, scope.tenantId, options);
        if (users.length === 0) return [];
        const { grants } = await this.tenantSettings.getSettings(scope, db);
        return users.map((user) =>
          actorOf(
            {
              id: user.id,
              email: user.email,
              name: user.name,
              tenantId: user.tenant_id,
              roles: user.roles,
              agentCode: user.agent_code,
            },
            grants,
          ),
        );
      },
      outer,
    );
  }

  /**
   * Sends one notification to each user, inside the caller's transaction when there is one.
   * NTF-5: only active users of the tenant receive; NTF-3: a user who turned the event off does
   * not, nor does one whose role is not told of it (decided 23/12/2026).
   */
  async notify(
    scope: Scope,
    userIds: string[],
    input: NotificationInput,
    outer?: EntityManager,
  ): Promise<number> {
    const ids = [...new Set(userIds)].filter(isId);
    if (ids.length === 0) return 0;
    return this.tenantDb.run(
      scope,
      async (db) => {
        const recipients = await this.users
          .get()
          .recipients(db, scope.tenantId, ids);
        const wanted = recipients.filter(
          (user) =>
            hearsType(user.roles, input.type) &&
            wantsInApp(user.notification_prefs ?? undefined, input.type),
        );
        if (wanted.length === 0) return 0;
        const fresh = [];
        // In one order: addToUnread locks per person, and two jobs must not wait for each other
        for (const user of wanted.toSorted((a, b) => (a.id < b.id ? -1 : 1))) {
          const row = {
            tenantId: scope.tenantId,
            userId: user.id,
            type: input.type,
            data: input.data ?? {},
            link: input.link,
          };
          if (!input.adds || !(await addToUnread(db, row))) fresh.push(row);
        }
        if (fresh.length > 0) await insertNotifications(db, fresh);
        // NTF-1: the bell updates at once instead of at its next poll
        afterCommit(db, () =>
          this.realtime.toUsers(
            wanted.map((user) => user.id),
            RealtimeEvent.NotificationNew,
          ),
        );
        return wanted.length;
      },
      outer,
    );
  }

  /**
   * Section 2.2: asks for `notify`, in the caller's transaction, through the outbox. The worker
   * makes the notifications seconds after the commit, with the same checks (NTF-3, NTF-5) as at
   * that moment; a change that rolls back asks for nothing.
   */
  async notifyLater(
    scope: Scope,
    userIds: string[],
    input: NotificationInput,
    outer?: EntityManager,
  ): Promise<void> {
    const ids = [...new Set(userIds)].filter(isId);
    if (ids.length === 0) return;
    const request: NotificationRequest = {
      userIds: ids,
      type: input.type,
      data: input.data ?? {},
      link: input.link,
      ...(input.adds && { adds: true }),
    };
    await this.tenantDb.run(
      scope,
      (db) =>
        enqueue(db, {
          tenantId: scope.tenantId,
          topic: NOTIFICATION_REQUESTED,
          payload: { ...request },
        }),
      outer,
    );
  }

  /** `notifyAgent` through the outbox: the holder of the code is found now, notified later. */
  async notifyAgentLater(
    scope: Scope,
    agentCode: string,
    input: NotificationInput,
    options: { except?: string | string[]; db?: EntityManager } = {},
  ): Promise<void> {
    const user = (await this.usersByAgent(scope, [agentCode], options.db)).get(
      agentCode,
    );
    const skip = [options.except ?? []].flat();
    if (!user || skip.includes(user)) return;
    await this.notifyLater(scope, [user], input, options.db);
  }

  /**
   * Worker: makes the notifications an outbox row asked for. A job may run twice (section 5.5),
   * so the row's id is claimed in notice_keys in the same transaction as the notifications.
   */
  async deliverRequested(message: OutboxMessageData): Promise<number> {
    const scope = { tenantId: message.tenantId };
    const request = message.payload as unknown as NotificationRequest;
    return this.tenantDb.run(scope, async (db) => {
      const fresh = await claimKeys(db, scope.tenantId, [
        outboxNoticeKey(message.id),
      ]);
      if (fresh.length === 0) return 0;
      const { userIds, ...input } = request;
      return this.notify(scope, userIds, input, db);
    });
  }

  /** The active users holding these agent codes (ROLE-2: one per code). */
  async usersByAgent(
    scope: Scope,
    agentCodes: string[],
    outer?: EntityManager,
  ): Promise<Map<string, string>> {
    const codes = [...new Set(agentCodes.filter(Boolean))];
    if (codes.length === 0) return new Map();
    const users = await this.tenantDb.run(
      scope,
      (db) => this.users.get().activeByAgent(db, scope.tenantId, codes),
      outer,
    );
    return new Map(users.map((user) => [user.agent_code, user.id]));
  }

  /**
   * Notifies whoever holds an agent code, unless that is the person who acted (or someone who is
   * told another way, such as a mentioned user).
   */
  async notifyAgent(
    scope: Scope,
    agentCode: string,
    input: NotificationInput,
    options: { except?: string | string[]; db?: EntityManager } = {},
  ): Promise<number> {
    const user = (await this.usersByAgent(scope, [agentCode], options.db)).get(
      agentCode,
    );
    const skip = [options.except ?? []].flat();
    if (!user || skip.includes(user)) return 0;
    return this.notify(scope, [user], input, options.db);
  }

  /**
   * Claims keys the scheduler has not used before and returns the new ones, so each reminder goes
   * out once even when a round runs twice. The primary key settles races between rounds.
   */
  async claim(scope: Scope, keys: string[]): Promise<Set<string>> {
    const unique = [...new Set(keys)];
    if (unique.length === 0) return new Set();
    const claimed = await this.tenantDb.run(scope, (db) =>
      claimKeys(db, scope.tenantId, unique),
    );
    return new Set(claimed.map((row) => row.key));
  }
}
