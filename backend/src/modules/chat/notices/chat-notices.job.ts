import { Injectable, OnModuleInit } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { claimLease } from '../../../core/persistence/job-lock.js';
import { QueueService } from '../../../core/queue/queue.service.js';
import { PlatformDb } from '../../../core/tenancy/platform-db.js';
import { TenantDb } from '../../../core/tenancy/tenant-db.js';
import { PresenceService } from '../../presence/presence.api.js';
import { NotificationsService } from '../../notifications/notifications.api.js';
import { ChatFilesService } from '../files/chat-files.service.js';
import { activeTenantIds } from '../../tenants/tenants.api.js';
import { memberNumbersOf } from '../../users/users.api.js';
import { dueNotices, markNotified } from './chat-notices.queries.js';

/** K6 (decided 14/11/2026): how long a message waits unread before its member is notified. */
export const UNREAD_NOTICE_MS = 5 * 60_000;
const TICK_MS = 60_000;
const LOCK = 'chat-notices';

/**
 * Realtime slice C4: once a minute, members with messages unread for 5 minutes get one in-app
 * notification per conversation (not again until they read it or more arrive), unless the
 * conversation is muted or they are online and active right now. Unsent uploads are cleared in the
 * same round. A BullMQ scheduler on the `notifications` queue starts it in the worker process
 * (section 8); a lease in job_locks keeps two rounds from starting in the same minute, like the
 * reminder rounds.
 */
@Injectable()
export class ChatNoticesJob implements OnModuleInit {
  private readonly owner = randomUUID();

  constructor(
    private readonly tenantDb: TenantDb,
    private readonly platformDb: PlatformDb,
    private readonly notifications: NotificationsService,
    private readonly presence: PresenceService,
    private readonly files: ChatFilesService,
    private readonly queues: QueueService,
  ) {}

  /** Every minute, run by the worker only; tests call tick() with a fixed clock instead. */
  onModuleInit(): void {
    this.queues.schedule({
      queue: 'notifications',
      name: LOCK,
      cron: '* * * * *',
      run: () => this.tick(),
    });
  }

  /** One round for every active GA. Returns false when another instance holds the lease. */
  async tick(now = new Date()): Promise<boolean> {
    const won = await this.platformDb.run('scheduler', (db) =>
      claimLease(db, {
        name: LOCK,
        owner: this.owner,
        until: new Date(now.getTime() + TICK_MS - 5_000),
        now,
      }),
    );
    if (!won) return false;
    const tenants = await this.platformDb.run('scheduler', (db) =>
      activeTenantIds(db),
    );
    for (const { id } of tenants) {
      await this.unread(id, now);
      await this.files.removeUnsent(id, now);
    }
    return true;
  }

  private async unread(tenantId: string, now: Date): Promise<void> {
    const online = new Set(
      (await this.presence.state(tenantId, now.getTime())).online,
    );
    await this.tenantDb.run({ tenantId }, async (db) => {
      const due = await dueNotices(
        db,
        tenantId,
        new Date(now.getTime() - UNREAD_NOTICE_MS),
      );
      // Member numbers (presence bitmaps) are kept on the account, so users gives them
      const memberNo = new Map(
        (due.length > 0
          ? await memberNumbersOf(db, tenantId, [
              ...new Set(due.map((row) => row.user_id)),
            ])
          : []
        ).map((user) => [user.id, user.member_no]),
      );
      for (const row of due) {
        // Online and active: they see the chat icon's count already
        const no = memberNo.get(row.user_id) ?? null;
        if (no !== null && online.has(no)) continue;
        await this.notifications.notify(
          { tenantId },
          [row.user_id],
          {
            type: 'CHAT_UNREAD',
            data: {
              count: Number(row.last_seq) - Number(row.from_seq),
              ...(row.kind === 'GROUP'
                ? { conversationId: row.conversation_id }
                : { userId: row.other_id ?? '' }),
            },
            link: `/chat?c=${row.conversation_id}`,
          },
          db,
        );
        await markNotified(db, row.conversation_id, row.user_id, row.last_seq);
      }
    });
  }
}
