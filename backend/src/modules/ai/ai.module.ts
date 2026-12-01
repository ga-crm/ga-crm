import { Module } from '@nestjs/common';
import { AccessModule } from '../access/access.module.js';
import { NotificationsModule } from '../notifications/notifications.module.js';
import { ClientsModule } from '../clients/clients.module.js';
import { LeadsModule } from '../leads/leads.module.js';
import { TenantsModule } from '../tenants/tenants.module.js';
import { WorkModule } from '../work/work.module.js';
import { AiAdminController } from './ai-admin.controller.js';
import { AiModelFactory } from './ai-chat-models.js';
import { AiChatController } from './ai-chat.controller.js';
import { AiChatService } from './ai-chat.service.js';
import { AiAutomationService } from './ai-automation.service.js';
import { AiDb } from './ai-db.js';
import { AiMemoryService } from './ai-memory.service.js';
import { AiProviderClient } from './ai-provider.client.js';
import { AiSettingsService } from './ai-settings.service.js';

/** Chapter 14 (AI). Slice 7a: settings, provider keys and models. Slice 7b: conversations. */
@Module({
  imports: [
    TenantsModule,
    AccessModule,
    LeadsModule,
    ClientsModule,
    WorkModule,
    NotificationsModule,
  ],
  controllers: [AiAdminController, AiChatController],
  providers: [
    AiSettingsService,
    AiProviderClient,
    AiModelFactory,
    AiChatService,
    AiDb,
    AiMemoryService,
    AiAutomationService,
  ],
  exports: [AiSettingsService],
})
export class AiModule {}
