import { Injectable, Logger, type OnModuleInit } from '@nestjs/common';
import type { EntityManager } from 'typeorm';
import { QueueService } from '../../../core/queue/queue.service.js';
import { PlatformDb } from '../../../core/tenancy/platform-db.js';
import {
  NOTICE_KEY_DAYS,
  RETENTION_DAYS,
} from '../shared/notification.rules.js';
import {
  deleteNoticeKeysBefore,
  deleteNotificationsBefore,
} from './notification-retention.queries.js';

const DAY_MS = 86_400_000;
/** Rows per transaction, so the clean-up never holds a long lock. */
const CHUNK = 5_000;

/** What one clean-up deleted. */
export interface RetentionRun {
  notifications: number;
  noticeKeys: number;
}

/**
 * Section 4.4 (G7 stage 5): every night at 02:45 Vietnam time, on the `maintenance` queue, the
 * notifications older than 180 days (section 18.7) and the de-duplication keys older than 60 days
 * (decided 11/11/2026) are deleted in every GA, 5,000 rows per transaction. Deleting by age only,
 * it can run twice or stop half way: the next run carries on.
 */
@Injectable()
export class NotificationRetentionJob implements OnModuleInit {
  private readonly logger = new Logger(NotificationRetentionJob.name);

  constructor(
    private readonly platformDb: PlatformDb,
    private readonly queues: QueueService,
  ) {}

  /** Run by the worker only; tests call cleanup() with a fixed clock. */
  onModuleInit(): void {
    this.queues.schedule({
      queue: 'maintenance',
      name: 'notification-retention',
      cron: '45 2 * * *',
      run: () => this.cleanup(),
    });
  }

  async cleanup(now = new Date()): Promise<RetentionRun> {
    const run = {
      notifications: await this.deleteAll(
        new Date(now.getTime() - RETENTION_DAYS * DAY_MS),
        deleteNotificationsBefore,
      ),
      noticeKeys: await this.deleteAll(
        new Date(now.getTime() - NOTICE_KEY_DAYS * DAY_MS),
        deleteNoticeKeysBefore,
      ),
    };
    if (run.notifications + run.noticeKeys > 0)
      this.logger.log(
        `Deleted ${run.notifications} old notifications and ${run.noticeKeys} old notice keys`,
      );
    return run;
  }

  private async deleteAll(
    before: Date,
    remove: (db: EntityManager, before: Date, limit: number) => Promise<number>,
  ): Promise<number> {
    let deleted = 0;
    for (;;) {
      const count = await this.platformDb.run('maintenance', (db) =>
        remove(db, before, CHUNK),
      );
      deleted += count;
      if (count < CHUNK) return deleted;
    }
  }
}
