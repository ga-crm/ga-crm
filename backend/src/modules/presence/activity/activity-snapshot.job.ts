import { Injectable, type OnModuleInit } from '@nestjs/common';
import { QueueService } from '../../../core/queue/queue.service.js';
import { ActivityService } from './activity.service.js';

/**
 * Every hour, on the hour, the day bitmaps of daily active users are copied from Redis into
 * `activity_days` (docs/thiet-ke-chat-realtime.md section 6.3). A BullMQ scheduler on the
 * `maintenance` queue runs it in the worker (G7 stage 5); before, a timer in every process did,
 * one of them per hour through a Redis lock. The lock stays (one copy per hour, also when the
 * previous release still runs its timer during a deploy), and merging makes a repeat harmless.
 */
@Injectable()
export class ActivitySnapshotJob implements OnModuleInit {
  constructor(
    private readonly activity: ActivityService,
    private readonly queues: QueueService,
  ) {}

  /** Run by the worker only; tests call ActivityService.snapshot() with a fixed clock. */
  onModuleInit(): void {
    this.queues.schedule({
      queue: 'maintenance',
      name: 'activity-snapshot',
      cron: '0 * * * *',
      run: () => this.activity.snapshot(),
    });
  }
}
