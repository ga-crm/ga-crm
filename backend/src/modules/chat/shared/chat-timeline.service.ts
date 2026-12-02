import { Injectable } from '@nestjs/common';
import type { EntityManager } from 'typeorm';
import type { Actor } from '../../../common/rbac.js';
import { afterCommit } from '../../../core/persistence/after-commit.js';
import { AuditAction, AuditService } from '../../audit/audit.api.js';
import { RealtimeEvent, RealtimeService } from '../../realtime/realtime.api.js';
import { toMessage, toPage } from './chat-message.view.js';
import type { ChatMessage } from './chat-message.view.js';
import { userNames } from '../../users/users.api.js';
import {
  currentMembers,
  messagesAfter,
  messagesBefore,
} from './chat-users.queries.js';
import {
  insertMessage,
  takeNextSeq,
  touchConversation,
} from './chat.queries.js';
import type {
  MessagePageQuery,
  NewMessage,
  SystemEvent,
} from './chat.types.js';

/**
 * The stream of messages of a conversation, shared by every capability that writes to it or reads
 * it: storing a message and pushing it to the members after commit, SYSTEM messages, pages, and
 * the audit of a group change. Called inside the caller's transaction.
 */
@Injectable()
export class ChatTimelineService {
  constructor(
    private readonly audit: AuditService,
    private readonly realtime: RealtimeService,
  ) {}

  /** Takes the next number of the conversation and stores the message; pushed after commit. */
  async append(
    db: EntityManager,
    tenantId: string,
    id: string,
    input: NewMessage,
  ): Promise<ChatMessage> {
    const seq = await takeNextSeq(db, id);
    const row = await insertMessage(db, tenantId, id, seq, input);
    const message = toMessage({ ...row, sender_name: input.senderName });
    const members = (await currentMembers(db, id)).map((member) => member.id);
    afterCommit(db, () => {
      this.realtime.toUsers(members, RealtimeEvent.ChatMessage, message);
    });
    return message;
  }

  /** A SYSTEM message ("X added Y"); the actor is in `data` so the browser can word it. */
  async system(
    db: EntityManager,
    tenantId: string,
    id: string,
    actor: Actor,
    event: SystemEvent,
  ): Promise<void> {
    // Names as they were at the time, so "A removed B" still reads right after B has gone
    const named =
      'userIds' in event
        ? event.userIds
        : 'newOwnerId' in event && event.newOwnerId
          ? [event.newOwnerId]
          : [];
    const names: Record<string, string> = named.length
      ? Object.fromEntries(
          (await userNames(db, tenantId, named)).map((row) => [
            row.id,
            row.name,
          ]),
        )
      : {};
    await this.append(db, tenantId, id, {
      senderId: null,
      senderName: null,
      kind: 'SYSTEM',
      body: null,
      data: { ...event, actorId: actor.id, actorName: actor.name, names },
    });
    const members = (await currentMembers(db, id)).map((member) => member.id);
    afterCommit(db, () =>
      this.realtime.toUsers(members, RealtimeEvent.ChatConversation, {
        conversationId: id,
      }),
    );
  }

  /** A message was edited or recalled: its members reload it after commit. */
  async announceUpdate(
    db: EntityManager,
    id: string,
    seq: number,
  ): Promise<void> {
    await touchConversation(db, id);
    const members = (await currentMembers(db, id)).map((member) => member.id);
    afterCommit(db, () =>
      this.realtime.toUsers(members, RealtimeEvent.ChatUpdated, {
        conversationId: id,
        seq,
      }),
    );
  }

  /** A page of messages after `joinedSeq`, oldest first. */
  async page(
    db: EntityManager,
    id: string,
    joinedSeq: number,
    query: MessagePageQuery,
  ) {
    const limit = query.limit ?? 50;
    if (query.after !== undefined) {
      const rows = await messagesAfter(
        db,
        id,
        joinedSeq,
        query.after,
        limit + 1,
      );
      return toPage(rows, limit, false);
    }
    const rows = await messagesBefore(
      db,
      id,
      joinedSeq,
      query.before ?? null,
      limit + 1,
    );
    return toPage(rows, limit, true);
  }

  /** A change to a group (title, members, roles), audited in the same transaction. */
  async auditGroup(
    db: EntityManager,
    actor: Actor,
    id: string,
    meta: Record<string, unknown>,
  ): Promise<void> {
    await this.audit.record(
      {
        tenantId: actor.tenantId,
        userId: actor.id,
        action: AuditAction.Update,
        entity: 'conversation',
        entityId: id,
        meta,
      },
      db,
    );
  }
}
