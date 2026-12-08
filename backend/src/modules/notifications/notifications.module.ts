import { Module } from '@nestjs/common';
import { AgentsModule } from '../agents/agents.api.js';
import { TenantsModule } from '../tenants/tenants.api.js';
import { NotificationRequestsJob } from './delivery/notification-requests.job.js';
import { NotificationsService } from './delivery/notifications.service.js';
import { NotificationsController } from './inbox/notifications.controller.js';
import { NotificationInboxService } from './inbox/inbox.service.js';
import { NotificationPrefsController } from './preferences/notification-prefs.controller.js';
import { NotificationPrefsService } from './preferences/notification-prefs.service.js';
import { NotificationRetentionJob } from './retention/notification-retention.job.js';
import { NotificationUsersService } from './shared/notification-users.service.js';
import { TeamActivityService } from './team/team-activity.service.js';

/**
 * Chapter 15 (NTF). Other modules call NotificationsService inside their own transactions; what a
 * request asks for goes through the outbox (NotificationRequestsJob). Old notifications and
 * de-duplication keys go nightly (NotificationRetentionJob).
 */
@Module({
  imports: [AgentsModule, TenantsModule],
  controllers: [NotificationsController, NotificationPrefsController],
  providers: [
    NotificationsService,
    NotificationRequestsJob,
    NotificationRetentionJob,
    NotificationInboxService,
    NotificationPrefsService,
    NotificationUsersService,
    TeamActivityService,
  ],
  exports: [NotificationsService, NotificationUsersService, TeamActivityService],
})
export class NotificationsModule {}
