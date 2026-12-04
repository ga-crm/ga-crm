import { Injectable } from '@nestjs/common';
import type { Actor } from '../../../common/rbac.js';
import { afterCommit } from '../../../core/persistence/after-commit.js';
import { TenantDb } from '../../../core/tenancy/tenant-db.js';
import { RealtimeEvent, RealtimeService } from '../../realtime/realtime.api.js';
import { notificationScope } from '../shared/notification.access.js';
import type { ListNotificationsQueryDto, MarkReadDto } from './inbox.dto.js';
import {
  markRead,
  notificationPage,
  subjectNames,
  unreadCount,
} from './inbox.queries.js';
import { toInboxItem } from './notification.view.js';

/** Section 17.12: the signed-in person's own notifications (NTF-1). */
@Injectable()
export class NotificationInboxService {
  constructor(
    private readonly tenantDb: TenantDb,
    private readonly realtime: RealtimeService,
  ) {}

  /** Section 17.12 GET /notifications: one's own, newest first, with the names they mention. */
  async list(actor: Actor, query: ListNotificationsQueryDto) {
    const scope = notificationScope(actor);
    return this.tenantDb.run(scope, async (db) => {
      const [items, total] = await notificationPage(
        db,
        scope.tenantId,
        actor.id,
        query,
      );
      const unread = await unreadCount(db, scope.tenantId, actor.id);
      const names = await subjectNames(db, scope.tenantId, items);
      return {
        items: items.map((item) => toInboxItem(item, names)),
        page: query.page,
        pageSize: query.pageSize,
        total,
        unread,
      };
    });
  }

  /** The bell (NTF-1). */
  async unreadCount(actor: Actor): Promise<{ unread: number }> {
    const scope = notificationScope(actor);
    return {
      unread: await this.tenantDb.run(scope, (db) =>
        unreadCount(db, scope.tenantId, actor.id),
      ),
    };
  }

  /** Section 17.12 POST /notifications/read. Someone else's ids are ignored. */
  async markRead(actor: Actor, dto: MarkReadDto): Promise<void> {
    const scope = notificationScope(actor);
    if (!dto.all && !dto.ids?.length) return;
    await this.tenantDb.run(scope, async (db) => {
      await markRead(db, scope.tenantId, actor.id, dto);
      // The user's other tabs and devices lower their count too
      afterCommit(db, () =>
        this.realtime.toUsers([actor.id], RealtimeEvent.NotificationRead),
      );
    });
  }
}
