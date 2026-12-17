import { ConfigModule } from '@nestjs/config';
import { validateEnv } from './config/env.validation.js';
import { ENTITIES } from './app.entities.js';
import { DbModule } from './core/db/db.module.js';
import { OutboxModule } from './core/outbox/outbox.module.js';
import { QueueModule } from './core/queue/queue.module.js';
import { RedisModule } from './core/redis/redis.module.js';
import { StorageModule } from './core/storage/storage.module.js';
import { AgentsModule } from './modules/agents/agents.module.js';
import { AiModule } from './modules/ai/ai.module.js';
import { AssignmentsModule } from './modules/assignments/assignments.module.js';
import { AuditModule } from './modules/audit/audit.module.js';
import { AuthModule } from './modules/auth/auth.module.js';
import { CampaignsModule } from './modules/campaigns/campaigns.module.js';
import { ChatModule } from './modules/chat/chat.module.js';
import { ClientsModule } from './modules/clients/clients.module.js';
import { FeedbackModule } from './modules/feedback/feedback.module.js';
import { NotebookModule } from './modules/notebook/notebook.module.js';
import { GeoModule } from './modules/geo/geo.module.js';
import { ImportsModule } from './modules/imports/imports.module.js';
import { LeadsModule } from './modules/leads/leads.module.js';
import { NotificationsModule } from './modules/notifications/notifications.module.js';
import { PlatformModule } from './modules/platform/platform.module.js';
import { PresenceModule } from './modules/presence/presence.module.js';
import { ProductsModule } from './modules/products/products.module.js';
import { RealtimeModule } from './modules/realtime/realtime.module.js';
import { ReportsModule } from './modules/reports/reports.module.js';
import { TenantsModule } from './modules/tenants/tenants.module.js';
import { UsersModule } from './modules/users/users.module.js';
import { WorkModule } from './modules/work/work.module.js';

/**
 * What every process of the backend loads (docs/thiet-ke-he-thong.md section 2.1: one codebase,
 * one build, a different start command): configuration, the database, the Redis cache, object
 * storage, the queues and the outbox relay. AppModule (main.ts) and WorkerModule (worker.ts) both
 * start from here.
 */
export const INFRASTRUCTURE_MODULES = [
  // process.env is filled by config/load-env.side-effect.ts before this runs
  ConfigModule.forRoot({
    isGlobal: true,
    ignoreEnvFile: true,
    validate: validateEnv,
  }),
  DbModule.forRoot(ENTITIES),
  RedisModule,
  StorageModule,
  QueueModule,
  OutboxModule,
];

/**
 * Every business module, in the order their routes appear. The worker loads them all too, because
 * its jobs call the services of most of them; with no HTTP server their controllers serve nothing.
 */
export const FEATURE_MODULES = [
  RealtimeModule,
  PresenceModule,
  AuditModule,
  TenantsModule,
  UsersModule,
  AuthModule,
  PlatformModule,
  ProductsModule,
  GeoModule,
  AgentsModule,
  NotificationsModule,
  LeadsModule,
  ClientsModule,
  AssignmentsModule,
  ImportsModule,
  CampaignsModule,
  WorkModule,
  ReportsModule,
  AiModule,
  ChatModule,
  FeedbackModule,
  NotebookModule,
];
