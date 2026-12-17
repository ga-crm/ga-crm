import { HttpStatus, Injectable } from '@nestjs/common';
import { ApiException, ErrorCode, forbidden } from '../../../common/errors.js';
import { escapeLike } from '../../../common/pagination.js';
import type { Actor } from '../../../common/rbac.js';
import { afterCommit } from '../../../core/persistence/after-commit.js';
import { TenantDb } from '../../../core/tenancy/tenant-db.js';
import { AuditAction, AuditService } from '../../audit/audit.api.js';
import { RealtimeEvent, RealtimeService } from '../../realtime/realtime.api.js';
import {
  assertActive,
  chatScope,
  membershipOf,
} from '../shared/chat.access.js';
import { canManage, directKey, GROUP_MAX } from '../shared/chat.rules.js';
import { ChatTimelineService } from '../shared/chat-timeline.service.js';
import { avatarStamps, colleagues } from '../../users/users.api.js';
import {
  conversationRows,
  currentMembers,
} from '../shared/chat-users.queries.js';
import { toColleague, toConversationItem } from './conversation.view.js';
import type { ChatPrefsDto, CreateGroupDto } from './conversations.dto.js';
import {
  clearForMember,
  directByKey,
  insertDirect,
  insertGroup,
  insertGroupMembers,
  insertPair,
  renameConversation,
  savePrefs,
  unhideForMember,
  unreadCount,
} from './conversations.queries.js';

/**
 * Realtime slices C2 and C3: one-to-one and group conversations inside a GA. Rows live in
 * PostgreSQL under row-level security. Conversations and membership changes are audited; messages
 * are not, one by one (the table itself is the record; decisions.md, 14/11/2026).
 */
@Injectable()
export class ConversationsService {
  constructor(
    private readonly tenantDb: TenantDb,
    private readonly audit: AuditService,
    private readonly realtime: RealtimeService,
    private readonly timeline: ChatTimelineService,
  ) {}

  /** K1: anyone active in the GA, to start a conversation with. */
  async people(actor: Actor, q?: string) {
    const scope = chatScope(actor);
    const search = q ? `%${escapeLike(q)}%` : null;
    const { rows, avatars } = await this.tenantDb.run(scope, async (db) => {
      const rows = await colleagues(db, scope.tenantId, actor.id, search);
      const ids = rows.map((row) => row.id);
      return { rows, avatars: await avatarStamps(db, scope.tenantId, ids) };
    });
    return { items: rows.map((row) => toColleague(row, avatars)) };
  }

  /** The actor's conversations, pinned first then the most recent. */
  async list(actor: Actor) {
    const scope = chatScope(actor);
    // Decided 18/12/2026 (owner): photos come from the users module, one statement for the list
    const { rows, avatars } = await this.tenantDb.run(scope, async (db) => {
      const rows = await conversationRows(db, scope.tenantId, actor.id);
      const others = rows.flatMap((row) =>
        row.other_id ? [row.other_id] : [],
      );
      return { rows, avatars: await avatarStamps(db, scope.tenantId, others) };
    });
    return { items: rows.map((row) => toConversationItem(row, avatars)) };
  }

  /** The number on the chat icon: unread messages of conversations that are not muted. */
  async unreadTotal(actor: Actor): Promise<{ unread: number }> {
    const scope = chatScope(actor);
    const unread = await this.tenantDb.run(scope, (db) =>
      unreadCount(db, scope.tenantId, actor.id),
    );
    return { unread };
  }

  /** One conversation with its current members. TEN-3: not a member (or another GA) looks missing. */
  async get(actor: Actor, id: string) {
    const scope = chatScope(actor);
    return this.tenantDb.run(scope, async (db) => {
      const me = await membershipOf(db, id, actor.id);
      const listed = await currentMembers(db, id);
      const avatars = await avatarStamps(
        db,
        scope.tenantId,
        listed.map((member) => member.id),
      );
      const members = listed.map((member) => ({
        ...member,
        avatarAt: avatars.get(member.id) ?? null,
      }));
      const other =
        me.kind === 'DIRECT'
          ? members.find((member) => member.id !== actor.id)
          : undefined;
      return {
        id,
        kind: me.kind,
        title: me.kind === 'DIRECT' ? (other?.name ?? null) : me.title,
        role: me.role,
        lastSeq: Number(me.last_seq),
        members,
      };
    });
  }

  /** Opens the one-to-one conversation with a colleague, creating it the first time. */
  async openDirect(actor: Actor, userId: string): Promise<{ id: string }> {
    const scope = chatScope(actor);
    if (userId === actor.id)
      throw new ApiException(HttpStatus.BAD_REQUEST, ErrorCode.InvalidInput);
    const key = directKey(actor.id, userId);
    return this.tenantDb.run(scope, async (db) => {
      await assertActive(db, scope.tenantId, [userId]);
      const created = await insertDirect(db, scope.tenantId, key, actor.id);
      if (!created) {
        const existing = await directByKey(db, scope.tenantId, key);
        await unhideForMember(db, existing.id, actor.id);
        return { id: existing.id };
      }
      await insertPair(db, scope.tenantId, created.id, [actor.id, userId]);
      await this.audit.record(
        {
          tenantId: scope.tenantId,
          userId: actor.id,
          action: AuditAction.Create,
          entity: 'conversation',
          entityId: created.id,
          meta: { kind: 'DIRECT' },
        },
        db,
      );
      return { id: created.id };
    });
  }

  /** C3: a group; the creator owns it. */
  async createGroup(
    actor: Actor,
    dto: CreateGroupDto,
  ): Promise<{ id: string }> {
    const scope = chatScope(actor);
    const others = [...new Set(dto.memberIds)].filter((id) => id !== actor.id);
    if (others.length + 1 > GROUP_MAX)
      throw new ApiException(HttpStatus.CONFLICT, ErrorCode.ChatGroupTooLarge);
    return this.tenantDb.run(scope, async (db) => {
      await assertActive(db, scope.tenantId, others);
      const conversation = await insertGroup(
        db,
        scope.tenantId,
        dto.title,
        actor.id,
      );
      await insertGroupMembers(db, scope.tenantId, conversation.id, actor.id, [
        actor.id,
        ...others,
      ]);
      await this.timeline.system(db, scope.tenantId, conversation.id, actor, {
        event: 'created',
      });
      await this.audit.record(
        {
          tenantId: scope.tenantId,
          userId: actor.id,
          action: AuditAction.Create,
          entity: 'conversation',
          entityId: conversation.id,
          meta: { kind: 'GROUP', members: others.length + 1 },
        },
        db,
      );
      return conversation;
    });
  }

  async rename(actor: Actor, id: string, title: string): Promise<void> {
    const scope = chatScope(actor);
    await this.tenantDb.run(scope, async (db) => {
      const me = await membershipOf(db, id, actor.id);
      if (me.kind !== 'GROUP' || !canManage(me.role)) throw forbidden();
      await renameConversation(db, id, title);
      await this.timeline.system(db, scope.tenantId, id, actor, {
        event: 'renamed',
        title,
      });
      await this.timeline.auditGroup(db, actor, id, { fields: ['title'] });
    });
  }

  /** Mute (left out of the chat icon's count) and pin (listed first), for the actor only. */
  async setPrefs(actor: Actor, id: string, dto: ChatPrefsDto): Promise<void> {
    const scope = chatScope(actor);
    await this.tenantDb.run(scope, async (db) => {
      await membershipOf(db, id, actor.id);
      await savePrefs(db, id, actor.id, {
        muted: dto.muted ?? null,
        pinned: dto.pinned ?? null,
      });
      afterCommit(db, () =>
        this.realtime.toUsers([actor.id], RealtimeEvent.ChatConversation, {
          conversationId: id,
        }),
      );
    });
  }

  /**
   * Decided 18/12/2026 (owner): "delete the conversation", on the actor's side only, as Facebook
   * does. The others keep every message and the GA head may still review it (K3); a newer message
   * brings it back to the actor's list, without what was deleted. Audited, without any text.
   */
  async clear(actor: Actor, id: string): Promise<void> {
    const scope = chatScope(actor);
    await this.tenantDb.run(scope, async (db) => {
      await membershipOf(db, id, actor.id);
      const upToSeq = await clearForMember(db, id, actor.id);
      await this.audit.record(
        {
          tenantId: scope.tenantId,
          userId: actor.id,
          action: AuditAction.Delete,
          entity: 'conversation_history',
          entityId: id,
          meta: { upToSeq },
        },
        db,
      );
      afterCommit(db, () =>
        this.realtime.toUsers([actor.id], RealtimeEvent.ChatConversation, {
          conversationId: id,
        }),
      );
    });
  }
}
