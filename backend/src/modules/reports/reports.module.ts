import { Module } from '@nestjs/common';
import { AgentsModule } from '../agents/agents.api.js';
import { ClientsModule } from '../clients/clients.api.js';
import { LeadsModule } from '../leads/leads.api.js';
import { TenantsModule } from '../tenants/tenants.api.js';
import { ActivitiesController } from './activities/activities.controller.js';
import { ActivitiesService } from './activities/activities.service.js';
import { ActivityDetailsService } from './activities/activity-details.service.js';
import { CareController } from './care/care.controller.js';
import { CareService } from './care/care.service.js';
import { ConversionController } from './conversion/conversion.controller.js';
import { ConversionService } from './conversion/conversion.service.js';
import { HandoversService } from './conversion/handovers.service.js';
import { DashboardController } from './dashboard/dashboard.controller.js';
import { DashboardService } from './dashboard/dashboard.service.js';
import { ExportController } from './export/export.controller.js';
import { ExportService } from './export/export.service.js';
import { FunnelController } from './funnel/funnel.controller.js';
import { FunnelService } from './funnel/funnel.service.js';
import { PipelineController } from './pipeline/pipeline.controller.js';
import { PipelineService } from './pipeline/pipeline.service.js';
import { ReportAccess } from './shared/report-scope.access.js';

/** Chapter 13 (RPT), read only. */
@Module({
  imports: [
    AgentsModule,
    LeadsModule,
    TenantsModule,
    // R7 counts clients with the client list's own signal rules
    ClientsModule,
  ],
  // All under /reports with static paths only, so the order is that of the old single controller
  controllers: [
    DashboardController,
    ConversionController,
    ActivitiesController,
    FunnelController,
    PipelineController,
    CareController,
    ExportController,
  ],
  providers: [
    ReportAccess,
    DashboardService,
    ConversionService,
    HandoversService,
    ActivitiesService,
    ActivityDetailsService,
    FunnelService,
    PipelineService,
    CareService,
    ExportService,
  ],
})
export class ReportsModule {}
