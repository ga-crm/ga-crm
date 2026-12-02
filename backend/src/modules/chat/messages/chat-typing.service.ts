import { Injectable } from '@nestjs/common';
import type { OnModuleInit } from '@nestjs/common';
import { isId } from '../../../common/pagination.js';
import { TenantDb } from '../../../core/tenancy/tenant-db.js';
import { SocketHooksService } from '../../realtime/realtime.api.js';
import { ChatMemberCache } from '../shared/chat-member-cache.service.js';
import { currentMemberIds } from '../shared/chat.queries.js';

/**
 * C2: the realtime gateway asks this module who hears that someone is typing. It registers here at
 * start-up rather than importing chat, which announces messages through realtime
 * (docs/kien-truc-backend.md, section 6.2).
 */
@Injectable()
export class ChatTypingService implements OnModuleInit {
  constructor(
    private readonly tenantDb: TenantDb,
    private readonly hooks: SocketHooksService,
    private readonly memberCache: ChatMemberCache,
  ) {}

  onModuleInit(): void {
    this.hooks.onTyping((tenantId, conversationId, userId) =>
      this.typingTargets(tenantId, conversationId, userId),
    );
  }

  /** For typing indicators: the other members, if `userId` is one (cached briefly). */
  async typingTargets(
    tenantId: string,
    id: string,
    userId: string,
  ): Promise<string[]> {
    if (!isId(id)) return [];
    let ids = this.memberCache.fresh(id);
    if (!ids) {
      ids = await this.tenantDb.run({ tenantId }, (db) =>
        currentMemberIds(db, id),
      );
      this.memberCache.remember(id, ids);
    }
    return ids.includes(userId)
      ? ids.filter((member) => member !== userId)
      : [];
  }
}
