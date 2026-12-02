import { Module } from '@nestjs/common';
import { TenantsModule } from '../tenants/tenants.api.js';
import { NotificationRequestsJob } from './delivery/notification-requests.job.js';
import { NotificationsService } from './delivery/notifications.service.js';
import { NotificationsController } from './inbox/notifications.controller.js';
import { NotificationInboxService } from './inbox/inbox.service.js';
import { NotificationPrefsController } from './preferences/notification-prefs.controller.js';
import { NotificationPrefsService } from './preferences/notification-prefs.service.js';
import { NotificationUsersService } from './shared/notification-users.service.js';

/**
 * Chapter 15 (NTF). Other modules call NotificationsService inside their own transactions; what a
 * request asks for goes through the outbox (NotificationRequestsJob).
 */
@Module({
  imports: [TenantsModule],
  controllers: [NotificationsController, NotificationPrefsController],
  providers: [
    NotificationsService,
    NotificationRequestsJob,
    NotificationInboxService,
    NotificationPrefsService,
    NotificationUsersService,
  ],
  exports: [NotificationsService, NotificationUsersService],
})
export class NotificationsModule {}
