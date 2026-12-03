import { Global, Module } from '@nestjs/common';
import { ActivityController } from './activity/activity.controller.js';
import { ActivitySnapshotJob } from './activity/activity-snapshot.job.js';
import { ActivityService } from './activity/activity.service.js';
import { LastSeenService } from './online/last-seen.service.js';
import { PresenceController } from './online/presence.controller.js';
import { PresenceService } from './online/presence.service.js';

/** Global, because the REST session guard counts each request towards daily active users. */
@Global()
@Module({
  controllers: [PresenceController, ActivityController],
  providers: [
    PresenceService,
    LastSeenService,
    ActivityService,
    ActivitySnapshotJob,
  ],
  exports: [PresenceService, ActivityService],
})
export class PresenceModule {}
