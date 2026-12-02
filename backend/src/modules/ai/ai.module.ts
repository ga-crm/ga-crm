import { Module } from '@nestjs/common';
import { AccessModule } from '../access/access.api.js';
import { ClientsModule } from '../clients/clients.api.js';
import { LeadsModule } from '../leads/leads.api.js';
import { NotificationsModule } from '../notifications/notifications.api.js';
import { TenantsModule } from '../tenants/tenants.api.js';
import { UsersModule } from '../users/users.api.js';
import { WorkModule } from '../work/work.api.js';
import { AiModelFactory } from './adapters/ai-chat-model.adapter.js';
import { AiProviderClient } from './adapters/ai-provider.adapter.js';
import { AiAutomationController } from './automation/ai-automation.controller.js';
import { AiAutomationJob } from './automation/ai-automation.job.js';
import { AiAutomationService } from './automation/ai-automation.service.js';
import { AiAnswerService } from './chat/ai-answer.service.js';
import { AiChatController } from './chat/ai-chat.controller.js';
import { AiConversationsService } from './chat/ai-conversations.service.js';
import { AiPreferencesService } from './chat/ai-preferences.service.js';
import { AiSuggestionsService } from './suggestions/ai-suggestions.service.js';
import { AiSummaryService } from './chat/ai-summary.service.js';
import { AiTurnService } from './chat/ai-turn.service.js';
import { AiDb } from './crm-context/ai-db.service.js';
import { AiMemoryController } from './memory/ai-memory.controller.js';
import { AiMemoryLearningService } from './memory/ai-memory-learning.service.js';
import { AiMemoryService } from './memory/ai-memory.service.js';
import { AiKeysService } from './settings/ai-keys.service.js';
import { AiAdminController } from './settings/ai-settings.controller.js';
import { AiSettingsService } from './settings/ai-settings.service.js';
import { AiUserDb } from './shared/ai-user-db.service.js';
import { AiBudgetService } from './usage/ai-budget.service.js';

/** Chapter 14 (AI). The capabilities and their files: docs/kien-truc-backend.md, section 8. */
@Module({
  imports: [
    TenantsModule,
    AccessModule,
    LeadsModule,
    ClientsModule,
    WorkModule,
    NotificationsModule,
    UsersModule,
  ],
  controllers: [
    AiAdminController,
    AiChatController,
    AiMemoryController,
    AiAutomationController,
  ],
  providers: [
    AiProviderClient,
    AiModelFactory,
    AiUserDb,
    AiKeysService,
    AiSettingsService,
    AiBudgetService,
    AiDb,
    AiConversationsService,
    AiPreferencesService,
    AiAnswerService,
    AiSuggestionsService,
    AiSummaryService,
    AiTurnService,
    AiMemoryService,
    AiMemoryLearningService,
    AiAutomationService,
    AiAutomationJob,
  ],
  exports: [AiSettingsService],
})
export class AiModule {}
