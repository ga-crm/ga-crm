import { Module } from '@nestjs/common';
import { AccessModule } from '../access/access.api.js';
import { AgentsModule } from '../agents/agents.api.js';
import { AssignmentsModule } from '../assignments/assignments.api.js';
import { LeadsModule } from '../leads/leads.api.js';
import { NotificationsModule } from '../notifications/notifications.api.js';
import { ProductsModule } from '../products/products.api.js';
import { UsersModule } from '../users/users.api.js';
import { ClientAssignmentController } from './assignment/client-assignment.controller.js';
import { ClientAssignmentService } from './assignment/client-assignment.service.js';
import { RemovedAgentClientsService } from './assignment/removed-agent-clients.service.js';
import { ClientCareController } from './care/client-care.controller.js';
import { ClientCommentsService } from './care/client-comments.service.js';
import { ClientInsightsService } from './care/client-insights.service.js';
import { ImportFilesService } from './care/import-files.service.js';
import { ClientNotesService } from './care/client-notes.service.js';
import { ClientFamilyController } from './family/client-family.controller.js';
import { ClientFamilyService } from './family/client-family.service.js';
import { LeadLinkService } from './lead-link/lead-link.service.js';
import { LeadLinkSuggestionsService } from './lead-link/lead-link-suggestions.service.js';
import { LeadLinksController } from './lead-link/lead-links.controller.js';
import { ContractListController } from './contracts/contract.controller.js';
import { ContractListService } from './contracts/contract.service.js';
import { ClientListController } from './list/client-list.controller.js';
import { ClientListService } from './list/client-list.service.js';
import { ClientPoliciesController } from './policies/client-policies.controller.js';
import { PolicyBuilderService } from './policies/policy-builder.service.js';
import { PolicyContactService } from './policies/policy-contact.service.js';
import { PolicyCreateService } from './policies/policy-create.service.js';
import { PolicyUpdateService } from './policies/policy-update.service.js';
import { ProductPoliciesService } from './policies/product-policies.service.js';
import { ClientDetailService } from './profile/client-detail.service.js';
import { ClientProfileController } from './profile/client-profile.controller.js';
import { ClientProfileService } from './profile/client-profile.service.js';
import { LeadConvertService } from './lead-link/lead-convert.service.js';
import { ClientPlacementService } from './profile/client-placement.service.js';
import { ClientRemovalService } from './profile/client-removal.service.js';
import { ProductLinesController } from './product-lines/product-line.controller.js';
import { ProductLinesService } from './product-lines/product-line.service.js';
import { ProductLinkService } from './product-lines/product-link.service.js';
import { ProgramsController } from './programs/programs.controller.js';
import { ProgramsService } from './programs/programs.service.js';
import { ClientRecordsController } from './records/client-records.controller.js';
import { ClientRecordsService } from './records/client-records.service.js';
import { ClientAccess } from './shared/client.access.js';
import { ClientHooksService } from './shared/client-hooks.service.js';
import { ClientTagService } from './tag/client-tag.service.js';
import { ClientLinksService } from './shared/client-links.service.js';
import { ActivityImportService } from './success-import/activity-import.service.js';
import { SuccessImportService } from './success-import/success-import.service.js';

/** Chapter 10: clients, policies, family, care and the lead-to-client link. */
@Module({
  imports: [
    AccessModule, AgentsModule, LeadsModule, NotificationsModule,
    ProductsModule, AssignmentsModule, UsersModule,
  ],
  // Express matches routes in this order: the list's `clients/counts` comes before `clients/:clientId`
  controllers: [
    ContractListController,
    ProductLinesController,
    ClientListController,
    ClientAssignmentController,
    ClientProfileController,
    ClientPoliciesController,
    ClientFamilyController,
    ClientCareController,
    ClientRecordsController,
    ProgramsController,
    LeadLinksController,
  ],
  providers: [
    ClientAccess,
    ClientHooksService,
    ImportFilesService,
    ClientLinksService,
    ClientListService,
    ContractListService,
    ProductLinesService, ProductLinkService,
    ClientProfileService, ClientPlacementService, ClientRemovalService,
    ClientDetailService,
    PolicyBuilderService, PolicyCreateService,
    PolicyUpdateService, PolicyContactService,
    ProductPoliciesService,
    ClientAssignmentService, RemovedAgentClientsService,
    ClientInsightsService,
    ClientNotesService, ClientCommentsService,
    ClientFamilyService,
    ClientRecordsService,
    LeadLinkService, LeadLinkSuggestionsService, LeadConvertService,
    SuccessImportService,
    ActivityImportService,
    ProgramsService, ClientTagService,
  ],
  exports: [
    ClientAccess, ClientLinksService, ClientListService, ClientDetailService,
    SuccessImportService, LeadLinkService, ActivityImportService, ImportFilesService, ClientTagService,
  ],
})
export class ClientsModule {}
