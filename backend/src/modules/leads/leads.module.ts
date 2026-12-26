import { Module } from '@nestjs/common';
import { ProductsModule } from '../products/products.api.js';
import { TenantsModule } from '../tenants/tenants.api.js';
import { NotificationsModule } from '../notifications/notifications.api.js';
import { AgentsModule } from '../agents/agents.api.js';
import { AccessModule } from '../access/access.api.js';
import { AssignmentsModule } from '../assignments/assignments.api.js';
import { LeadActivityController } from './activity/lead-activity.controller.js';
import { LeadCommentsService } from './activity/lead-comments.service.js';
import { LeadNotesService } from './activity/lead-notes.service.js';
import { CareLogController } from './care/care-log.controller.js';
import { CareLogService } from './care/care-log.service.js';
import { LeadTasksService } from './activity/lead-tasks.service.js';
import { DepartedLeadsService } from './assignment/departed-leads.service.js';
import { RemovedAgentLeadsService } from './assignment/removed-agent-leads.service.js';
import { LeadAssignmentController } from './assignment/lead-assignment.controller.js';
import { LeadAssignmentService } from './assignment/lead-assignment.service.js';
import { LeadReleaseService } from './assignment/lead-release.service.js';
import { LeadImportService } from './import/lead-import.service.js';
import { LeadCountsService } from './list/lead-counts.service.js';
import { LeadAgentOverviewService } from './list/lead-agent-overview.service.js';
import { LeadExportController } from './export/lead-export.controller.js';
import { LeadExportService } from './export/lead-export.service.js';
import { LeadListController } from './list/lead-list.controller.js';
import { LeadListService } from './list/lead-list.service.js';
import { LeadOptionsController } from './options/lead-options.controller.js';
import { LeadOptionsEditorService } from './options/lead-options-editor.service.js';
import { LeadOptionsService } from './options/lead-options.service.js';
import { LeadCreateService } from './pipeline/lead-create.service.js';
import { LeadDetailService } from './pipeline/lead-detail.service.js';
import { LeadUpdateService } from './pipeline/lead-update.service.js';
import { LeadsController } from './pipeline/leads.controller.js';
import { LeadMergeService } from './removal/lead-merge.service.js';
import { LeadPurgeJob } from './removal/lead-purge.job.js';
import { LeadDescriptionImagesService } from './note-images/lead-description-images.service.js';
import { LeadNoteImagesController } from './note-images/lead-note-images.controller.js';
import { LeadNoteImagesJob } from './note-images/lead-note-images.job.js';
import { LeadNoteImagesService } from './note-images/lead-note-images.service.js';
import { LeadRemovalController } from './removal/lead-removal.controller.js';
import { LeadRemovalService } from './removal/lead-removal.service.js';
import { LeadAccess } from './shared/lead.access.js';
import { LeadDeadlineService } from './shared/lead-deadline.service.js';
import { LeadReassignService } from './shared/lead-reassign.service.js';
import { LeadSupportersController } from './supporters/lead-supporters.controller.js';
import { LeadSupportersService } from './supporters/lead-supporters.service.js';
import { SupportRequestsService } from './supporters/support-requests.service.js';
import { LeadTagService } from './tag/lead-tag.service.js';
import { TaskStoreService } from './activity/task-store.service.js';
import { ClientNamesService } from './pipeline/client-names.service.js';
import { CampaignStoreService } from './shared/campaign-store.service.js';
import { UsersModule } from '../users/users.api.js';

/** What other modules inject, through leads.api.ts. */
const EXPORTED = [
  LeadAccess,
  TaskStoreService,
  CampaignStoreService,
  ClientNamesService,
  LeadReassignService,
  LeadDeadlineService,
  LeadCreateService,
  LeadDetailService,
  LeadListService, LeadCountsService,
  LeadReleaseService,
  LeadRemovalService,
  LeadOptionsService,
  LeadImportService,
  LeadUpdateService,
  LeadTagService,
];

@Module({
  imports: [
    AccessModule, AgentsModule, TenantsModule, NotificationsModule,
    ProductsModule, AssignmentsModule, UsersModule,
  ],
  // Express matches routes in this order: the controllers with static paths under `leads/`
  // (`leads/board`, `leads/deleted`, `leads/departed`...) come before `leads/:id`
  controllers: [
    LeadListController,
    LeadExportController,
    LeadRemovalController,
    LeadAssignmentController,
    LeadsController,
    LeadActivityController,
    CareLogController,
    LeadNoteImagesController,
    LeadSupportersController,
    LeadOptionsController,
  ],
  providers: [
    ...EXPORTED,
    LeadExportService, LeadAssignmentService, DepartedLeadsService, RemovedAgentLeadsService,
    LeadNotesService, LeadCommentsService, LeadTasksService, LeadNoteImagesService, LeadNoteImagesJob, LeadDescriptionImagesService,
    LeadSupportersService, SupportRequestsService, LeadMergeService, LeadPurgeJob,
    LeadOptionsEditorService, LeadAgentOverviewService, CareLogService,
  ],
  exports: EXPORTED,
})
export class LeadsModule {}
