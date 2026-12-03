import { Injectable } from '@nestjs/common';
import { notFound } from '../../../common/errors.js';
import { escapeLike, isId } from '../../../common/pagination.js';
import type { Actor } from '../../../common/rbac.js';
import { TenantDb } from '../../../core/tenancy/tenant-db.js';
import { AuditAction, AuditService } from '../../audit/audit.api.js';
import { chatScope } from '../shared/chat.access.js';
import { ChatTimelineService } from '../shared/chat-timeline.service.js';
import { currentMembers, reviewRows } from '../shared/chat-users.queries.js';
import type { MessagesQueryDto } from '../messages/messages.dto.js';
import type { ReviewQueryDto } from './review.dto.js';
import { conversationOfGa } from './review.queries.js';

/**
 * K3 (decided 14/11/2026): the GA head may read any conversation of the GA. The list shows who
 * chats with whom, not what; reading one is audited (CHAT_READ) page by page.
 */
@Injectable()
export class ReviewService {
  constructor(
    private readonly tenantDb: TenantDb,
    private readonly audit: AuditService,
    private readonly timeline: ChatTimelineService,
  ) {}

  /** K3: every conversation of the GA, for the GA head (who chats with whom, not what). */
  async reviewList(actor: Actor, query: ReviewQueryDto) {
    const scope = chatScope(actor);
    const search = query.q ? `%${escapeLike(query.q)}%` : null;
    return this.tenantDb.run(scope, async (db) => {
      const rows = await reviewRows(db, scope.tenantId, search, {
        limit: query.pageSize,
        offset: (query.page - 1) * query.pageSize,
      });
      return {
        items: rows.map((row) => ({
          id: row.id,
          kind: row.kind,
          title: row.title,
          memberNames: row.member_names,
          messages: Number(row.last_seq),
          lastMessageAt: row.last_message_at,
        })),
        page: query.page,
        pageSize: query.pageSize,
        total: rows[0]?.total ?? 0,
      };
    });
  }

  /** K3: the GA head reads a conversation; each page read is audited in the same transaction. */
  async reviewMessages(actor: Actor, id: string, query: MessagesQueryDto) {
    const scope = chatScope(actor);
    if (!isId(id)) throw notFound();
    return this.tenantDb.run(scope, async (db) => {
      const conversation = await conversationOfGa(db, scope.tenantId, id);
      if (!conversation) throw notFound();
      const page = await this.timeline.page(db, id, 0, query);
      await this.audit.record(
        {
          tenantId: scope.tenantId,
          userId: actor.id,
          action: AuditAction.ChatRead,
          entity: 'conversation',
          entityId: id,
          meta: {
            from: page.items[0]?.seq ?? null,
            to: page.items.at(-1)?.seq ?? null,
          },
        },
        db,
      );
      return {
        conversation: {
          id,
          kind: conversation.kind,
          title: conversation.title,
          members: await currentMembers(db, id),
        },
        ...page,
      };
    });
  }
}
