import { HttpStatus, Injectable } from '@nestjs/common';
import type { EntityManager } from 'typeorm';
import { ApiException, ErrorCode, notFound } from '../../../common/errors.js';
import { escapeLike } from '../../../common/pagination.js';
import type { Actor } from '../../../common/rbac.js';
import { afterCommit } from '../../../core/persistence/after-commit.js';
import { ObjectStorage } from '../../../core/storage/object-storage.js';
import { TenantDb } from '../../../core/tenancy/tenant-db.js';
import { NotificationsService } from '../../notifications/notifications.api.js';
import { RealtimeEvent, RealtimeService } from '../../realtime/realtime.api.js';
import { ChatCustomersService } from '../customers/customers.service.js';
import { chatScope, membershipOf } from '../shared/chat.access.js';
import { canEdit } from '../shared/chat.rules.js';
import { stickerAlone } from '../shared/chat-stickers.rules.js';
import { toMessage } from '../shared/chat-message.view.js';
import type { ChatMessage } from '../shared/chat-message.view.js';
import { ChatTimelineService } from '../shared/chat-timeline.service.js';
import {
  currentMembers,
  messageByClientId,
  searchRows,
} from '../shared/chat-users.queries.js';
import type {
  EditMessageDto,
  MessagesQueryDto,
  SendMessageDto,
} from './messages.dto.js';
import {
  advanceReadMark,
  attachFiles,
  deleteMessageFiles,
  editBody,
  ownMessageRow,
  readOwnMessage,
  unsentFiles,
  wipeMessage,
} from './messages.queries.js';

const isUniqueViolation = (error: unknown) =>
  (error as { code?: string } | null)?.code === '23505';

/**
 * Realtime slice C2: messages of a conversation. Each committed message is pushed to its members'
 * sockets; messages are not audited one by one (decisions.md, 14/11/2026).
 */
@Injectable()
export class MessagesService {
  constructor(
    private readonly tenantDb: TenantDb,
    private readonly realtime: RealtimeService,
    private readonly notifications: NotificationsService,
    private readonly storage: ObjectStorage,
    private readonly timeline: ChatTimelineService,
    private readonly customers: ChatCustomersService,
  ) {}

  /** A page of messages, oldest first. A member never sees what was sent before they joined. */
  async messages(actor: Actor, id: string, query: MessagesQueryDto) {
    const scope = chatScope(actor);
    return this.tenantDb.run(scope, async (db) => {
      const me = await membershipOf(db, id, actor.id);
      return this.timeline.page(db, id, Number(me.joined_seq), query);
    });
  }

  /**
   * Sends a message. The conversation row is locked while its number is taken, so one
   * conversation's messages are numbered 1, 2, 3... without gaps; different conversations still
   * write in parallel. A retry with the same clientMsgId returns the first message.
   */
  async send(
    actor: Actor,
    id: string,
    dto: SendMessageDto,
  ): Promise<ChatMessage> {
    const scope = chatScope(actor);
    for (let attempt = 0; ; attempt++) {
      try {
        return await this.tenantDb.run(scope, (db) =>
          this.sendOnce(db, scope.tenantId, actor, id, dto),
        );
      } catch (error) {
        // Two sends of the same clientMsgId at once: the second finds the first on retry
        if (attempt === 0 && isUniqueViolation(error)) continue;
        throw error;
      }
    }
  }

  /** The author fixes a message within 15 minutes. */
  async edit(
    actor: Actor,
    id: string,
    seq: number,
    dto: EditMessageDto,
  ): Promise<void> {
    const scope = chatScope(actor);
    await this.tenantDb.run(scope, async (db) => {
      await membershipOf(db, id, actor.id);
      const row = await this.ownMessage(db, id, seq, actor.id);
      // A sticker has no text to fix
      if (row.sticker)
        throw new ApiException(HttpStatus.BAD_REQUEST, ErrorCode.InvalidInput);
      if (!canEdit(row.created_at))
        throw new ApiException(
          HttpStatus.CONFLICT,
          ErrorCode.ChatEditWindowClosed,
        );
      const customers = await this.customers.tagged(
        actor,
        dto.customers ?? row.customers,
        dto.body,
        db,
        row.customers,
      );
      await editBody(db, id, seq, dto.body, customers);
      await this.timeline.announceUpdate(db, id, seq);
    });
  }

  /** The author recalls a message; its text is wiped, not hidden. */
  async recall(actor: Actor, id: string, seq: number): Promise<void> {
    const scope = chatScope(actor);
    await this.tenantDb.run(scope, async (db) => {
      await membershipOf(db, id, actor.id);
      await this.ownMessage(db, id, seq, actor.id);
      await wipeMessage(db, id, seq);
      // PDP: a recalled file is deleted, not hidden
      const keys = await deleteMessageFiles(db, id, seq);
      if (keys.length) afterCommit(db, () => this.storage.remove(keys));
      await this.timeline.announceUpdate(db, id, seq);
    });
  }

  /** Read up to `seq`; never goes back, never past the last message. Other members see it ("seen"). */
  async markRead(actor: Actor, id: string, seq: number): Promise<void> {
    const scope = chatScope(actor);
    await this.tenantDb.run(scope, async (db) => {
      await membershipOf(db, id, actor.id);
      const row = await advanceReadMark(db, id, actor.id, seq);
      if (!row) return;
      const members = (await currentMembers(db, id)).map((member) => member.id);
      afterCommit(db, () =>
        this.realtime.toUsers(members, RealtimeEvent.ChatRead, {
          conversationId: id,
          userId: actor.id,
          seq: Number(row.last_read_seq),
        }),
      );
    });
  }

  /**
   * Messages of the actor's conversations containing `q`, newest first. Diacritics and case are
   * ignored ("khach" finds "Khách"); a member never finds what was said before they joined.
   */
  async search(actor: Actor, q: string) {
    const scope = chatScope(actor);
    const rows = await this.tenantDb.run(scope, (db) =>
      searchRows(db, scope.tenantId, actor.id, escapeLike(q)),
    );
    return {
      items: rows.map((row) => ({
        conversationId: row.conversation_id,
        conversationTitle: row.kind === 'DIRECT' ? row.other_name : row.title,
        kind: row.kind,
        seq: Number(row.seq),
        body: row.body,
        senderName: row.sender_name,
        createdAt: row.created_at,
      })),
    };
  }

  /** One attempt of `send`, inside its transaction. */
  private async sendOnce(
    db: EntityManager,
    tenantId: string,
    actor: Actor,
    id: string,
    dto: SendMessageDto,
  ): Promise<ChatMessage> {
    const me = await membershipOf(db, id, actor.id);
    const existing = await messageByClientId(db, id, actor.id, dto.clientMsgId);
    if (existing) return toMessage(existing);

    const members = await currentMembers(db, id);
    // A one-to-one with someone who has left the GA is read-only
    if (me.kind === 'DIRECT' && members.some((member) => !member.active))
      throw new ApiException(HttpStatus.CONFLICT, ErrorCode.ChatMemberInactive);
    const memberIds = new Set(members.map((member) => member.id));
    const mentions =
      me.kind === 'GROUP'
        ? [...new Set(dto.mentions ?? [])].filter(
            (userId) => memberIds.has(userId) && userId !== actor.id,
          )
        : [];
    const body = dto.body ?? '';
    const fileIds = [...new Set(dto.fileIds ?? [])];
    if (!body && fileIds.length === 0 && !dto.sticker)
      throw new ApiException(HttpStatus.BAD_REQUEST, ErrorCode.InvalidInput);
    if (
      !stickerAlone({ sticker: dto.sticker, body, fileCount: fileIds.length })
    )
      throw new ApiException(HttpStatus.BAD_REQUEST, ErrorCode.InvalidInput);
    const files = await this.filesToSend(db, id, actor.id, fileIds);
    const customers = await this.customers.tagged(
      actor,
      dto.customers ?? [],
      body,
      db,
    );
    const message = await this.timeline.append(db, tenantId, id, {
      senderId: actor.id,
      senderName: actor.name,
      kind: 'TEXT',
      body,
      mentions,
      clientMsgId: dto.clientMsgId,
      data: {
        ...(dto.sticker && { sticker: dto.sticker }),
        ...(files.length > 0 && { files }),
        ...(customers.length > 0 && { customers }),
      },
    });
    if (fileIds.length) await attachFiles(db, fileIds, message.seq);
    // K6: someone named in a group hears about it at once, even with the group muted
    if (mentions.length)
      await this.notifications.notifyLater(
        { tenantId },
        mentions,
        {
          type: 'CHAT_MENTION',
          data: { userId: actor.id, conversationId: id },
          link: `/chat?c=${id}&m=${message.seq}`,
        },
        db,
      );
    // Your own message counts as read
    await readOwnMessage(db, id, actor.id, message.seq);
    return message;
  }

  /** K8: files uploaded to this conversation by the sender and not sent yet, in the order given. */
  private async filesToSend(
    db: EntityManager,
    id: string,
    senderId: string,
    fileIds: string[],
  ) {
    if (fileIds.length === 0) return [];
    const files = await unsentFiles(db, id, senderId, fileIds);
    if (files.length !== fileIds.length) throw notFound();
    return fileIds.map((fileId) => {
      const file = files.find((item) => item.id === fileId)!;
      return {
        id: file.id,
        name: file.name,
        size: file.size,
        contentType: file.content_type,
        kind: file.kind,
      };
    });
  }

  private async ownMessage(
    db: EntityManager,
    id: string,
    seq: number,
    userId: string,
  ) {
    const row = await ownMessageRow(db, id, seq, userId);
    if (!row) throw notFound();
    return row;
  }
}
