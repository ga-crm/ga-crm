import { Module } from '@nestjs/common';
import { NotificationsModule } from '../notifications/notifications.api.js';
import { FeedbackController } from './inbox/feedback.controller.js';
import { FeedbackService } from './inbox/feedback.service.js';

/** Decided 17/12/2026 (owner): feedback on the platform, for the GA director. */
@Module({
  imports: [NotificationsModule],
  controllers: [FeedbackController],
  providers: [FeedbackService],
})
export class FeedbackModule {}
