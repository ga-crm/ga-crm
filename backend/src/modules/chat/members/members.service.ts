import { HttpStatus, Injectable } from '@nestjs/common';
import {
  ApiException,
  ErrorCode,
  forbidden,
  notFound,
} from '../../../common/errors.js';
import type { Actor } from '../../../common/rbac.js';
import { TenantDb } from '../../../core/tenancy/tenant-db.js';
import { RealtimeEvent, RealtimeService } from '../../realtime/realtime.api.js';
import {
  assertActive,
  chatScope,
  membershipOf,
} from '../shared/chat.access.js';
import {
  canManage,
  canRemove,
  GROUP_MAX,
  nextOwner,
} from '../shared/chat.rules.js';
import { ChatMemberCache } from '../shared/chat-member-cache.service.js';
import { ChatTimelineService } from '../shared/chat-timeline.service.js';
import { currentMembers } from '../shared/chat-users.queries.js';
import {
  addOrRejoin,
  makeOwner,
  markLeft,
  setMemberRole,
} from './members.queries.js';

/** Realtime slice C3: who is in a group and with which role. Each change is a SYSTEM message and audited. */
@Injectable()
export class MembersService {
  constructor(
    private readonly tenantDb: TenantDb,
    private readonly realtime: RealtimeService,
    private readonly timeline: ChatTimelineService,
    private readonly memberCache: ChatMemberCache,
  ) {}

  /** Adds people, or brings back people who left; they see the history from now on only. */
  async addMembers(actor: Actor, id: string, userIds: string[]): Promise<void> {
    const scope = chatScope(actor);
    await this.tenantDb.run(scope, async (db) => {
      const me = await membershipOf(db, id, actor.id);
      if (me.kind !== 'GROUP' || !canManage(me.role)) throw forbidden();
      const current = new Set(
        (await currentMembers(db, id)).map((member) => member.id),
      );
      const added = [...new Set(userIds)].filter(
        (userId) => !current.has(userId),
      );
      if (added.length === 0) return;
      if (current.size + added.length > GROUP_MAX)
        throw new ApiException(
          HttpStatus.CONFLICT,
          ErrorCode.ChatGroupTooLarge,
        );
      await assertActive(db, scope.tenantId, added);
      await addOrRejoin(db, scope.tenantId, id, added);
      this.memberCache.forget(id);
      await this.timeline.system(db, scope.tenantId, id, actor, {
        event: 'added',
        userIds: added,
      });
      await this.timeline.auditGroup(db, actor, id, { added });
    });
  }

  /** Removes someone, or leaves when it is the actor; an owner who leaves hands the group on. */
  async removeMember(actor: Actor, id: string, userId: string): Promise<void> {
    const scope = chatScope(actor);
    const removed = await this.tenantDb.run(scope, async (db) => {
      const me = await membershipOf(db, id, actor.id);
      if (me.kind !== 'GROUP') throw forbidden();
      const members = await currentMembers(db, id);
      const target = members.find((member) => member.id === userId);
      if (!target) throw notFound();
      const leaving = userId === actor.id;
      if (!leaving && !canRemove(me.role, target.role)) throw forbidden();

      await markLeft(db, id, userId);
      let newOwnerId: string | undefined;
      if (leaving && me.role === 'OWNER') {
        newOwnerId =
          nextOwner(
            members
              .filter((member) => member.id !== actor.id)
              .map((member) => ({ userId: member.id, role: member.role })),
          ) ?? undefined;
        if (newOwnerId) await makeOwner(db, id, newOwnerId);
      }
      this.memberCache.forget(id);
      await this.timeline.system(
        db,
        scope.tenantId,
        id,
        actor,
        leaving
          ? { event: 'left', ...(newOwnerId && { newOwnerId }) }
          : { event: 'removed', userIds: [userId] },
      );
      await this.timeline.auditGroup(
        db,
        actor,
        id,
        leaving ? { left: true } : { removed: [userId] },
      );
      return userId;
    });
    // The person who is no longer a member drops the conversation from their list
    this.realtime.toUsers([removed], RealtimeEvent.ChatConversation, {
      conversationId: id,
    });
  }

  /** The owner names admins, or takes the role back. */
  async setRole(
    actor: Actor,
    id: string,
    userId: string,
    role: 'ADMIN' | 'MEMBER',
  ): Promise<void> {
    const scope = chatScope(actor);
    await this.tenantDb.run(scope, async (db) => {
      const me = await membershipOf(db, id, actor.id);
      if (me.kind !== 'GROUP' || me.role !== 'OWNER' || userId === actor.id)
        throw forbidden();
      const target = (await currentMembers(db, id)).find(
        (member) => member.id === userId,
      );
      if (!target) throw notFound();
      if (target.role === role) return;
      await setMemberRole(db, id, userId, role);
      await this.timeline.system(db, scope.tenantId, id, actor, {
        event: 'role',
        userIds: [userId],
        role,
      });
      await this.timeline.auditGroup(db, actor, id, { role, userId });
    });
  }
}
