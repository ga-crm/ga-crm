import { Module } from '@nestjs/common';
import { ClientsModule } from '../clients/clients.api.js';
import { LeadsModule } from '../leads/leads.api.js';
import { TenantsModule } from '../tenants/tenants.api.js';
import { NotificationsModule } from '../notifications/notifications.api.js';
import { ChatController } from './conversations/conversations.controller.js';
import { ConversationsService } from './conversations/conversations.service.js';
import { ChatCustomersController } from './customers/customers.controller.js';
import { ChatCustomersService } from './customers/customers.service.js';
import { ChatFilesController } from './files/chat-files.controller.js';
import { ChatFilesService } from './files/chat-files.service.js';
import { ChatMembersController } from './members/members.controller.js';
import { MembersService } from './members/members.service.js';
import { ChatTypingService } from './messages/chat-typing.service.js';
import { ChatMessagesController } from './messages/messages.controller.js';
import { MessagesService } from './messages/messages.service.js';
import { ChatNoticesJob } from './notices/chat-notices.job.js';
import { ChatReviewController } from './review/review.controller.js';
import { ReviewService } from './review/review.service.js';
import { ChatMemberCache } from './shared/chat-member-cache.service.js';
import { ChatTimelineService } from './shared/chat-timeline.service.js';

/** Realtime slices C2 to C4. RealtimeModule is global; ChatTypingService tells its gateway who hears typing. */
@Module({
  imports: [NotificationsModule, TenantsModule, LeadsModule, ClientsModule],
  controllers: [
    ChatController,
    ChatMembersController,
    ChatMessagesController,
    ChatFilesController,
    ChatReviewController,
    ChatCustomersController,
  ],
  providers: [
    ChatTimelineService,
    ChatMemberCache,
    ConversationsService,
    MembersService,
    MessagesService,
    ChatFilesService,
    ChatCustomersService,
    ReviewService,
    ChatNoticesJob,
    ChatTypingService,
  ],
})
export class ChatModule {}
