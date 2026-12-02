import { Injectable, type OnModuleInit } from '@nestjs/common';
import { OutboxTopics } from '../../../core/outbox/outbox-topics.service.js';
import { NOTIFICATION_REQUESTED } from './delivery.constants.js';
import { NotificationsService } from './notifications.service.js';

/**
 * Section 2.2: the notifications requests leave in the outbox (`notifyLater`) are made on the
 * `notifications` queue in the worker, then pushed to the browser (`notification.new`). Tests run
 * them where they stand with drainOutbox (backend/test/support/outbox.ts).
 */
@Injectable()
export class NotificationRequestsJob implements OnModuleInit {
  constructor(
    private readonly topics: OutboxTopics,
    private readonly notifications: NotificationsService,
  ) {}

  onModuleInit(): void {
    this.topics.consume(NOTIFICATION_REQUESTED, 'notifications', (message) =>
      this.notifications.deliverRequested(message),
    );
  }
}
