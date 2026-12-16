import { Module } from '@nestjs/common';
import { UsersModule } from '../users/users.api.js';
import { TenantsModule } from '../tenants/tenants.api.js';
import { AuthModule } from '../auth/auth.api.js';
import { AgentsModule } from '../agents/agents.api.js';
import { PlatformAdminBootstrap } from './bootstrap/platform-admin-bootstrap.service.js';
import { PlatformController } from './ga-management/ga-management.controller.js';
import { GaManagementService } from './ga-management/ga-management.service.js';
import { JobFailuresController } from './job-failures/job-failures.controller.js';
import { JobFailuresConsoleService } from './job-failures/job-failures.service.js';
import { MonitoringController } from './monitoring/monitoring.controller.js';
import { MonitoringService } from './monitoring/monitoring.service.js';
import { PlatformSettingsController } from './settings/platform-settings.controller.js';
import { PlatformSettingsService } from './settings/platform-settings.service.js';

@Module({
  imports: [TenantsModule, UsersModule, AuthModule, AgentsModule],
  controllers: [
    PlatformController,
    PlatformSettingsController,
    JobFailuresController,
    MonitoringController,
  ],
  providers: [
    GaManagementService,
    PlatformSettingsService,
    JobFailuresConsoleService,
    MonitoringService,
    PlatformAdminBootstrap,
  ],
})
export class PlatformModule {}
